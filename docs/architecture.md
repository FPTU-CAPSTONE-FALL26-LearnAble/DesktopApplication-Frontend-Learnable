# Architecture

How LearnAble Desktop is put together, and how an exam runs from sign-in to release. The words follow [GLOSSARY.md](../GLOSSARY.md); the reasons behind the main choices are in [adr/](adr/).

## Processes

| Part | Code | Owns | Trusts |
|---|---|---|---|
| Main process | `src/main` | Restriction state, admission, the sign-in session, the token vault, window, navigation and native controls, the local audit | Its own reads of the backend; nothing from the renderer |
| Preload | `src/preload` | `window.learnable`: named, typed operations only | Nothing: it validates and forwards |
| Renderer | `src/renderer` | The exam-day screens, device check, exam player, answers and their sync | What main publishes about the lockdown |
| Native companion | `native/exam-companion` | Keyboard-shortcut blocking, process and VM observations | Runs as a standard user, over private pipes |
| Watchdog | `native/demo-watchdog` | Ending restrictions when a session's lease runs out or main stops answering | Starts before any restriction is applied |

The renderer runs sandboxed with context isolation. Every IPC handler checks that the call comes from the app's own main frame at the expected URL. A renderer message is a request or an observation, never a decision.

## Source layout and import rules

`@/*` resolves to `src/renderer/*` and `@shared/*` to `src/shared/*`. `npm run check:boundaries` enforces the rules below. It also rejects package cycles, deep imports into another feature, and renderer access to Node or Electron.

| Package | May import |
|---|---|
| `shared/domain` | Nothing app-specific: no React, Electron, Node or DOM types |
| `shared/contracts` | `shared/domain`, and Zod for wire schemas |
| `main` | Its own code, `shared`, Electron and Node |
| `preload` | `shared` and the Electron bridge |
| `renderer/types`, `renderer/lib`, `renderer/api` | `shared`, and the renderer layers below them |
| `renderer/shared` | Only itself (it is copied from the web repo; see [UI_SYNC.md](../UI_SYNC.md)) |
| `renderer/features/*` | The common renderer layers, plus the public `index.ts` of the features they are approved to use |
| `renderer/app` | Composes features through their public APIs |

To add a feature:
1. Create `renderer/features/<name>/` with a public `index.ts` that exports only what other code needs.
2. Keep state and reducers private to the feature.
3. Put shared business values in `shared/domain`, and wire schemas in `shared/contracts`.
4. Connect features in `renderer/app`. If one feature must import another, approve that edge in `scripts/check-boundaries.mjs`.

## Exam day

The renderer walks the student through the exam-day routes in `features/exam-day`:

sign in → confirm the exam → wait for check-in → check devices → accept the notices → wait for the exam to open → exam

- **Check-in and opening are the lecturer's.** The desktop learns about them only by polling the schedule's entry status. It opens no WebSocket.
- **Notices before the start.** The activity-record and camera-recording notices are accepted before the exam starts. The backend refuses to start an attempt while a needed notice is not accepted.
- **No Start button.** When entry status allows it, main admits the student and the exam opens by itself. A failed or unclear admission re-reads entry status before Retry can try again.

## Lockdown session

Main runs one lockdown session at a time (`src/main/lockdown/coordinator.ts`). Its phases are published to the renderer as `LockdownState`:

1. **Pre-flight.** Main reads entry status and the student's identity (`main/preflight`). It builds the exam policy itself: a fixed local default, with institution rules layered on through a main-only port. Then it checks the computer against the policy. A required check that fails or can't be verified blocks entry. An optional one only warns. Each pre-flight can be used to enter once.
2. **Arming.** Main checks readiness again, then starts the watchdog lease and applies the reversible controls:
   - the fullscreen exam window;
   - the companion's shortcut blocking and process watch;
   - clipboard clearing, capture exclusion and navigation rules.

   If any required step fails, everything is undone in reverse order.
3. **Admitting.** With the restrictions on, main starts or reads the attempt itself through the backend. If nothing is confirmed within 15 seconds, the restrictions come off. An unclear outcome asks to reconcile the same attempt; it never creates another one.
4. **Active.** The student can answer. Every 10 seconds main reads the attempt. Those reads are the only thing that counts as contact with the service; the renderer can report trouble but never prove the service is up.
5. **Suspended.** Answering pauses, and the saved answers are kept. Each cause clears on its own when its condition is gone:

   | Cause | Lifts when |
   |---|---|
   | `service-disconnected`: no successful read for 30 s (`SERVICE_GRACE_MS`) | The next read succeeds |
   | `forbidden-process-detected`, `process-inspection-unavailable` | The app is closed, or inspection works again |
   | `required-input-control-failed`, `required-window-control-failed`, `required-surface-control-failed` | The control holds again |
   | `sign-in-refused` | The student signs in again |
   | `deadline-expired` | Only a later deadline from the backend; the client never adds time |
   | `submission-reconciliation` | The backend says the attempt is already finished: main holds it for the real outcome |

   Staff cannot resume a session: there is no staff authorization ([ADR 0009](adr/0009-no-staff-authorization-without-backend-support.md)).
6. **Released.** The restrictions come off in one of three ways:
   - Normally, after main has read the backend's own submission receipt itself (`verified-submission`).
   - Through an emergency exit.
   - When the lease ends.

   Leaving early never counts as submitting.

**Profiles.** Only the `demo` profile can arm restrictions today. Development builds get it from `VITE_DEV_SCHEDULE_PROFILE=demo`. The production `student-owned` profile fails closed until it is approved.

A demo lease is 5 minutes. To run a whole exam under restrictions, a development build can set `VITE_DEV_LEASE_MINUTES` (whole minutes, 5 to 360). Packaged builds ignore both variables.

## Recovery

Recovery comes first ([ADR 0002](adr/0002-demo-recovery-takes-priority-over-lockdown.md), [ADR 0010](adr/0010-bound-production-recovery-with-an-independent-lease.md)).

- **One fixed lease per session.** The watchdog enforces it on its own, and the companion exits when it ends. A demo lease is 5 minutes, or `VITE_DEV_LEASE_MINUTES` in a development build. A production lease runs to the end of the schedule window plus 10 minutes, never more than 6 hours.
- **Watchdog.** It also ends the restrictions if main stops answering for 10 seconds.
- **Emergency exit.** `Ctrl+Alt+Shift+F12`, or the emergency button, ends the restrictions at once. Windows security and Task Manager stay available.
- **Nothing persists.** The app makes no lasting change to OS policy.

## Sign-in session and token vault

- **Who holds the tokens.** Main owns the sign-in and the refresh token, and renews them one at a time ([ADR 0013](adr/0013-main-owns-the-refresh-credential-and-serializes-rotation.md)).
- **Storage.** Tokens are stored with Electron `safeStorage` in `auth-token.enc` under the user-data folder, written through a temporary file and a rename. There is no plaintext fallback.
- **Renderer access.** The renderer only gets named token operations through the bridge.
- **Refused renewal during an exam.** Answering is suspended (`sign-in-refused`) until the student signs in again. The attempt is kept.

## Answers and submission

The exam player is `features/exam-taking/ExamRoute.tsx`, built on the shared `AssessmentPlayer`.

- **Saving.** Each edit is saved to `localStorage` under `learnable.exam.answers.v1:[candidate, attempt]`, then sent to the backend with its revision.
- **Unsure saves.** After a network error, the operation status is asked before anything is retried. A revision conflict asks the student to recover, and nothing is overwritten silently. "Saved" is shown only after the backend has acknowledged the edit.
- **Submitting.** The submission is journaled locally, so a lost response recovers the original receipt and never submits twice.
- **Known limits.**
  - The local copy is plaintext.
  - It is never cleaned up.
  - It can lose the latest edit on a hard crash.
  - It shares the roughly 5 MB `localStorage` quota.

## Question audio

- **Held by main.** Once main admits the student, it reads the attempt and downloads every question and option clip into memory (`main/exam-audio`). This uses a private in-memory session: no disk cache, no cookies. The signed links expire 10 minutes after each read, and the restricted exam window cannot reach the storage host. An expired or refused link makes main read the attempt again for fresh links. Clips are dropped when the session is idle or released.
- **Renderer access.** The player asks for a clip by attempt, question and option over `exam-audio:get` and plays it as a `blob:` URL. Main serves only the attempt it admitted. Without the bridge, or for an attempt main did not admit, the player fetches the snapshot's own link while it is still valid.
- **Playing.** When Chromium reports a screen reader (`app.isAccessibilitySupportEnabled()`), the question's audio starts by itself each time a question opens. Anyone can replay it with the button or Ctrl+5 (BR-19), or play an option. Moving to another question stops it.

## Local audit

Main keeps a private, bounded security log on the computer (`main/audit/store.ts`): at most 10 MB, kept for 7 days. Gaps in it are counted and disclosed. Nothing is uploaded, because the backend has no ingestion endpoint ([ADR 0011](adr/0011-keep-lockdown-audit-local-without-backend-ingestion.md)). The student is told so. It never records keystrokes, clipboard contents, credentials or answer text.

## UI shared with the web app

`src/renderer/shared` is copied unchanged from the web repository and checked by `npm run sync:check`. The web app is the source of truth: change a shared component there, then sync ([UI_SYNC.md](../UI_SYNC.md)).
