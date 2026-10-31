# Rich assessment player in the live desktop exam

Status: PHASES 1–4 FRONTEND IMPLEMENTED; PHASE 5 AUTOMATED VERIFICATION COMPLETE — full native/NVDA and backend acceptance remain open.
Date: 2026-10-31.

## Phase 1 implementation record

Implemented in canonical web shared UI and synchronized into the main desktop checkout with `.ui-sync.json`. The reference checkout and its uncommitted demo changes were left untouched. The linked header's visual composition already exists in the target as AssessmentPlayerShell + AssessmentPlayerOverview; retained those reusable pieces instead of introducing a duplicate AssessmentPlayerHeader.

Public contract additions to AssessmentPlayer:

- `navigation?: PlayerNavigation` and `onNavigationChange?`, where position contains `questionId`, `view`, and `filter`. Omit navigation for the existing uncontrolled demo; supply it with the callback for a host-controlled attempt. A missing/stale question ID displays the first available question without rewriting host state.
- `status`, `timer`, `saveStatus`, and `inputModeIndicator` presentation slots. No hardcoded connection claim.
- Optional `onStartOver`; its Review button is absent without a callback. `onGoToSubmission` now also renders a Review action. Options closes when requesting submission; missing action/setting callbacks disable their controls.
- `interactionLocked` disables the question fieldset, guards answer/reset/flag callbacks, and disables restart/submission actions while preserving navigation. Single/multiple choice and inline question patterns also receive their disabled prop. The host remains responsible for suppressing gesture events and asynchronous answer updates during submission; that integration belongs to Phase 4.
- `PlayerQuestion.stemLang` reaches the single/multiple-choice and inline headings and is inherited by other question content from the fieldset. Added a stable main landmark and page heading, and maintained sequential headings for Contents/Review.
- Header/status and Review actions wrap; removed the expanded overview height cap to avoid clipping its new actions. Filter counts use tabular digits.

Verification: desktop 39 test files / 250 tests and web 34 test files / 159 tests pass, including 7 additional player contract tests in each host; desktop typecheck, build, boundary checker, 9 boundary fixtures, sync integrity and whitespace checks pass. Secure-storage filesystem tests were rerun outside the sandbox. Both web and desktop builds pass. Web demo accessibility checks pass after correcting the page heading's document position. The changed web files have the same lint diagnostic counts as their HEAD versions; repository-wide web lint/color/contrast checks still fail for existing restyling/color violations and missing legacy contrast tokens. These failures are outside the Phase 1 changes (for example AuthShell.tsx, ExamDemoRoute.tsx, Workbench.tsx and scripts/check-contrast.mjs).

Chrome verification of the canonical player: Contents → Question, radio selection, footer answer status, and Review retaining the selected answer. Screenshot: `D:/Study/2026_Fall/SEP490/artifacts/phase1-assessment-player-review.jpg`. This is browser/demo verification, not Electron/NVDA acceptance. Live `/thi/:sessionId` still uses the old presentation until Phase 4; no backend or persistence behavior was changed.

## Phase 2 implementation record

Implemented the feature-local adapter in `src/renderer/features/exam-taking/adapters/assessmentPlayer.ts` and the validated presentation boundary in `components/ExamAssessmentPlayer.tsx`. The wrapper accepts actual exam questions/answers and candidate props, uses the shared player, excludes answers from other question sets, and renders an alert for invalid current data without deleting or rewriting saved work. It is ready for the Phase 4 route swap; the live route is not replaced yet.

Shared `PlayerQuestion.options` now accepts either legacy strings or `{ id, text, disabled? }` options. Single and multiple choice preserve explicit IDs even with duplicate display labels. Matching also accepts explicit IDs while retaining its existing generated IDs for legacy string demos. Stems, language and question IDs pass through unchanged. `toExamAnswer` validates selections against the question's exact server option IDs and produces the existing `{ questionId, optionId }` fields; the caller still owns timestamp creation and persistence.

Question transport validation now rejects blank question/option IDs, blank stems/labels, duplicate option IDs, duplicate question IDs, empty exams, and single-choice questions with fewer than two options. IDs are validated without trimming or rewriting them. The optional `kind` discriminator accepts only `single`; omitted kinds remain compatible with the legacy payload. Unsupported explicit kinds fail at the HTTP schema boundary instead of being silently stripped and rendered as single choice.

Clear-answer decision: no agreed backend deletion contract exists in this workspace. Used the planned conservative fallback: the live wrapper always supplies `canClearAnswer={false}` and no restart callback. The shared player disables reset controls when clearing is unavailable and blocks implicit clears such as unchecking the last choice. Existing demos retain clearing by default. Reset callbacks on underlying question patterns are optional so advanced question reset buttons also disable correctly. No nullable/empty-ID request, deletion endpoint, local-only removal, or tombstone format was invented. Durable clearing remains contingent on a backend contract and must be implemented together with persistence before enabling the capability.

Validation covers duplicate-label selection and restored IDs, unchanged HTTP answer payloads, invalid restored answers, unsupported question kinds, malformed data, orphan answers/flags, unavailable reset controls, and existing demo reset compatibility. Full desktop suite: 42 files / 285 tests pass (35 more than Phase 1). Full web suite: 34 files / 166 tests pass. Typecheck, both builds, 221-source-file desktop boundary check, 9 boundary fixtures, sync integrity and whitespace checks pass. Existing web lint/color checks remain failing with the same 674 lint diagnostics; Phase 2 does not change the unrelated violating workbench/auth/demo/style files. No Electron/NVDA acceptance was claimed for this adapter phase.

## Phase 3 implementation record

Implemented and connected the persistence/submission lifecycle to the existing live ExamRoute. The richer-player presentation swap remains Phase 4.

- `lib/autosave/answerStorage.ts` upgrades the existing IndexedDB database/store to version 2 without deleting data. New answer keys include candidate/session/question identity. Each edit carries a UUID revision; acknowledgement compares the current revision and marks it synced in the same read/write transaction, so an old response cannot overwrite a newer local selection.
- `lib/autosave/queue.ts` serializes local writes, retains failed writes in memory, exposes `waitForSaved()` and `retry()`, and handles offline/backoff recovery. Waiting includes local commits and in-flight network work. Retry also recovers read/acknowledgement failures after the write buffer is empty. Disposed queues suppress late updates and leave unsynced work recoverable.
- `hooks/useAutoSave.ts` exposes initialization/write errors and explicit recovery, prevents cross-scope answer/state updates, and retains the latest selection while a local write is retried. Local failures render a recovery message instead of an indefinite loading screen.
- `persistence/attemptStorage.ts` stores validated flags, question-ID navigation, a durable submission intent, and receipts under a candidate/session-scoped key. `app/routes/ExamEntryRoute.tsx` supplies candidate identity through auth's public API. The live flow is keyed by both candidate and session.
- `machine/submissionController.ts` implements loading, editing, saving, submitting, save/submit/storage errors, reconciliation, and acknowledged submission. It freezes edits synchronously, waits for all answer acknowledgements, records a pending POST before sending it, prevents concurrent submissions, and retries failures independently of the one-shot expiry callback. Retry after a navigation/flag storage failure does not inadvertently submit the exam.
- The current screen restores flags and position, closes confirmation on submit/expiry, blocks keyboard/gesture answer changes while locked, exposes recovery/retry messages, and shows the server receipt timestamp only after acknowledgement and local receipt persistence. Pending/submitted markers keep reloaded attempts locked; the desktop submitted IPC remains behind successful acknowledgement/recovery.
- `api/exam.ts` sends a persisted Idempotency-Key and fetches recovery status with `cache: no-store`. `shared/domain/exam.ts` and `shared/contracts/exam.ts` accept a provisional optional `submission` status extension on the existing session endpoint and validate receipt timestamps. Mocks implement that extension and stable per-session receipts. The obsolete direct-submit mutation hook was removed.

Backend boundary: no production backend implementation/agreement was verified. An absent submission extension is unknown. An unsent legacy/active attempt can still open; an ambiguous POST with unknown status stays locked and offers status retry, without a blind repeat POST or invented receipt. Idempotency, authoritative recovery, save conflict handling and acceptance of delayed offline work need backend agreement. The concrete wire contract and recovery rules are in `docs/EXAM_SUBMISSION_CONTRACT.md`.

Migration boundary: version-1 answer rows are retained but not silently assigned to a candidate. Existing legacy rows for an attempt require ownership verification before recovery; the UI shows a local-recovery error and directs persistent failures to the examiner. No reset/deletion fallback was added.

Verification: 45 desktop test files / 316 tests pass (31 added in this phase). Tests use the new fake-indexeddb development dependency to exercise real IndexedDB transaction semantics in memory, including old-ack/new-edit races, final-write ordering, acknowledgement failure recovery, offline reconnect, initialization failure, candidate/session isolation and legacy-data retention. Controller/route tests cover pending saves, duplicate submits, expiry retry, dropped responses, unknown/invalid status, failed intent/receipt storage, flags/position restoration, and late replies after disposal. Typecheck, build, 229-source-file boundary checks, 9 boundary fixtures, sync integrity and whitespace checks pass. Actual Electron/NVDA and packaged acceptance remain outstanding; no claim of production backend compatibility is made.

## Phase 4 implementation record

The live `/thi/:sessionId` route now mounts ExamAssessmentPlayer instead of ExamShell/QuestionCard/AnswerOptionList. It starts on Contents for a new attempt and restores scoped navigation, answers and flags. App composition supplies the authenticated candidate name/ID and the existing exam-day sign-out/reset callback. Loading, error recovery and acknowledged receipt screens stay outside the player.

- Connected the real timer, separate network/save indicators, gesture/camera state and submission feedback to the player slots. Hiding the timer only hides its display; expiry still locks edits, closes overlays and starts the Phase 3 submission pipeline. The timer uses serverClock; optional session `serverTime` supports reload synchronization, with a monotonic anchor that resists wall-clock rollback after synchronization.
- Options and Review enter the same confirmation dialog with real answered/unanswered counts. Controlled Options state and dialog focus handoff prevent stacked overlays. Cancel preserves the attempt. Navigation focuses the question/overview heading; dialogs restore focus to Options. Receipt focuses its heading, shows the acknowledged timestamp and offers sign out; it provides no return to editing.
- Text size uses the existing persisted a11y-profile API (100/125/150/200%). Contrast exposes the existing Light/Dark appearance settings. Language remains disabled until a real language preference exists. The single-choice label column now grows with its content to prevent overlap at 200% text.
- Gestures share controlled navigation: Contents → first question, last question → Review, Review → last question when moving backwards. Confirmation cycles actual single-choice option IDs only within a question. Options/settings/confirmation suppress gestures, and locked attempts reject edits. Camera initialization is guarded against duplicate starts and late completion after stop/unmount; receipt unmounts the active exam.
- Canonical shared changes (feedback slot, controlled Options, enabled settings, focus behavior and large-text grid) were made in the web repo and synchronized with the manifest. Live reset and Start over remain unavailable; real exams still use the single-choice API.

Verification: the full desktop suite passes (45 files / 327 tests), as does the full web suite. Desktop typecheck, build, 231-source-file boundary checks, 9 boundary fixtures and sync integrity pass; web build passes. After the final large-text CSS adjustment, the two affected desktop suites pass (20 tests) and typecheck passes. Web lint still reports the existing 674 problems, and its color-token check still fails in unchanged AuthShell/demo/style code. Browser mock acceptance covers sign-in/resume, saved selection, flagging, settings and submission; this is not packaged Electron/NVDA or production-backend acceptance. Screenshots are under the workspace `artifacts/phase4-*` paths.

Server idempotency/status, offline deadline policy and clear-answer transport remain provisional backend dependencies. Optional serverTime is accepted but cannot make an unsynchronized legacy server authoritative. Phase 5 retains full Electron/NVDA, camera, network/reload and packaged acceptance.

## Phase 5 implementation record

Added 13 desktop regression cases (4 also run in canonical web UI). The final desktop suite passes 47 files / 340 tests; web passes 34 files / 172 tests. New route/controller/queue integration tests use the real AutosaveQueue and fake-indexeddb transactions, replacing only HTTP and physical gesture recognition at their outer boundaries. They verify a newer edit during an older in-flight save, final acknowledgement before POST/desktop unlock, offline selection restoration, pending-submit locks across remount, dropped-response reconciliation without a duplicate POST, and durable receipt recovery. Focus tests cover asynchronous entry, restored questions, keyboard-only selection/navigation, filtered Contents, modal cancellation/settings close, and expiry during confirmation. Timer tests verify quiet ordinary ticks, one warning per threshold, the latest expiry callback and one-shot expiry.

Verification found and fixed three accessibility issues:

- Asynchronous recovery originally left focus outside the player. New optional `focusOnMount` focuses the recovered Contents/question heading in live exams; embedding hosts keep the old default without focus stealing.
- The Previous/Next navigation landmark had a noninteractive tab stop. Tab now reaches the actual buttons directly.
- A short native arrow press moved radio focus without selecting an answer: Radix's deferred focus could run after keyup cleared its internal selection flag. Single-choice now selects the enabled stable option ID on keydown while retaining Radix focus handling. Regression cases cover duplicate labels, exactly one change callback, disabled alternatives, wrapping, Home/End and modifier shortcuts. A normal, released arrow press is used in the route test. The fix was reproduced and verified in native Electron, with a selected answer and updated Answered footer/Review count.

Shared changes were made in the canonical web tree and synchronized. Desktop typecheck, production build, 233-source-file boundaries, 9 Node boundary fixtures, sync integrity and whitespace checks pass. Web production build and an unpacked Windows build (`electron-builder --dir --publish never`) pass. Web lint remains failing (673 diagnostics: one fewer than the preceding 674 baseline); color-token checks still fail in existing auth/demo/style work, and the legacy contrast script still expects removed tokens. These are not a clean release gate.

Native Electron verification used the existing development window and public `/thi-thu` shared-player demo: Contents → Question, Tab into radios, short Down selection, Answered footer and Review counts. Also launched the unpacked Windows app with an isolated profile and verified kiosk sign-in startup from app.asar without development toolbars, then closed that acceptance window. This is distinct from the live-route IndexedDB integration tests and earlier Phase 4 browser/mock verification. NVDA was not found in the available app inventory or standard install paths; speech behavior, physical camera/model inference, live native authentication and packaged backend flow were not certified. See `docs/EXAM_PLAYER_ACCEPTANCE.md` for evidence and the remaining manual acceptance procedure.

## Outcome and scope

Replace the live exam's ExamShell/QuestionCard/AnswerOptionList presentation with the richer AssessmentPlayer referenced in `desktop-assessment-player/src/renderer/shared/ui/patterns/exam/`. Preserve its header, contents table, filters, question view, review view, and footer navigation as the visual reference. Connect these views to the real session, answer persistence, timer, settings, gestures, proctoring, and submission lifecycle.

Implement against `DesktopApplication-Frontend-Learnable` on its current `feat/test-day-flow` branch. The reference checkout is on `feat/assessment-player` at `2ffef6f`, with unrelated uncommitted demo/router changes. Preserve those changes. Do not merge that checkout wholesale: it predates the package organization and uses `features/exam` rather than the target's `features/exam-taking`.

First delivery uses the existing single-choice API. The rich renderer's other question types remain available in demos; enabling them for real exams is a separate contract milestone described below. Adopting the rich player does not itself make all its question types safe to save or grade.

## Student flow

1. Complete the existing sign-in → confirmation → check-in → device check → start flow.
2. Open the live player on Contents after questions and local answers load. Show real candidate/session information, remaining time, and save status.
3. Open a question from Contents or the footer; answer, clear that answer, flag, and move between questions. All/unanswered/flagged filters use current attempt state.
4. Review the attempt, including unanswered and flagged counts. Selecting an item returns to that question without clearing any answer.
5. Choose Submit from Review or Options. Close Options before opening submission confirmation. Show answered/unanswered counts and allow returning to the attempt.
6. Confirm submission: lock editing, save all pending changes, then submit. Show a receipt only after server acknowledgement. On failure, retain answers and offer retry with a clear status.
7. On expiry, stop edits and start the same submission pipeline automatically. Offline/pending submission remains visibly pending and retries when possible; do not claim success until acknowledged.

Reload restores the current session, local answers, flags, and last player position. A submitted attempt must not reopen as editable after reload; this requires authoritative server attempt status.

## Ownership and integration

- `app/routes/ExamEntryRoute.tsx` continues composing exam-day and exam-taking. Supply candidate identity through app composition using auth's public API; exam-taking must not import auth or exam-day internals.
- `features/exam-taking/routes/ExamRoute.tsx` owns loading/error/submitted screens and mounts a feature-level live player container.
- New feature-local adapters and an attempt controller own domain-to-player mapping, navigation state, persistence coordination, and submission state. Keep HTTP execution in `renderer/api` and transport validation in `shared/contracts`.
- Shared player components remain presentational. They receive props/callbacks and never import stores, HTTP clients, Electron, or feature services.
- Preserve `/thi/:sessionId`, TestDayGuard, secure authentication, device handoff, and the existing no-consent-step behavior. Preserve the demo routes as regression references.
- Shared UI is owned by `Web-Frontend-LearnAble/src/shared`. Make shared API/layout changes there and sync them into the target desktop repo with the manifest. Do not hand-edit the desktop shared copy.

## Phase 1 — Reconcile the reference UI and define the live player contract

The reference uses AssessmentPlayerHeader; the target/current upstream uses AssessmentPlayerShell and AssessmentPlayerOverview. Compare those versions first and reproduce the linked header/layout in canonical shared UI without losing target accessibility behavior. Avoid a blind full-tree sync: upstream has unrelated local edits, and synchronization includes UI, a11y, tokens, and strings. Review the source revision and complete sync diff before integration.

Extend the canonical player with backwards-compatible props:

- Controlled navigation (`questionId`, `view`, `filter`) and a navigation callback, with demo defaults where needed. Use question IDs for restoration, resolving indices only in the UI.
- Optional header status slots for remaining time, save/connectivity status, and gesture state. Replace the hardcoded Connected label with supplied state; distinguish network reachability from acknowledged saves.
- An optional submit action in Review, plus the existing Options submission callback.
- Optional restart callback: hide Start over entirely when absent. Live exams never clear the whole attempt from this demo action.
- An interaction lock respected by question controls, clear-answer actions, and gesture answer changes while submitting or expired.
- Preserve question language metadata, focusable headings, and the main landmark used by the desktop accessibility flow.

Keep the reference's navigation and visual hierarchy. Add live status within that composition rather than nesting two exam shells.

Acceptance: demos still work; live configuration has no restart action; all visible actions have working callbacks; shared UI has no platform dependencies.

## Phase 2 — Adapt real questions and answers

Add and test a feature-local adapter from ExamQuestion to PlayerQuestion. Map `id`, `stem`, `stemLang`, and options without changing server identifiers.

The reference currently maps `options: string[]` to `{ id: optionText, text: optionText }`. Extend its shared question model to accept stable option IDs and labels while retaining compatibility with existing string-based demos. Two options with identical labels must remain distinct. Store/send server option IDs, never labels or array positions.

The player emits `undefined` when clearing an answer; today's API and queue only accept `optionId: string`. Define a validated clear-answer request with the backend (nullable option ID or a dedicated deletion endpoint) and persist a clear tombstone until acknowledged. Do not convert undefined to an empty string or merely delete the local answer. Until this contract is supported, hide/disable clear-answer controls in the live player through an explicit capability prop.

Reject invalid question/answer combinations visibly. Count answers only for questions in the current session. Never ship demo candidate names, questions, or image assets into the live route.

Acceptance: selection round-trips the exact server ID, duplicate labels work, restored answers render correctly, and clearing cannot silently diverge from server state.

## Phase 3 — Make persistence and submission reliable

Strengthen `lib/autosave/queue.ts` and `features/exam-taking/hooks/useAutoSave.ts` before wiring final submission:

- Serialize local writes and expose a wait-for-saved operation that includes writes still being committed to IndexedDB as well as network requests.
- Give each answer revision an identity. Acknowledging an older revision must never overwrite or mark a newer revision as synced; compare and update atomically in IndexedDB.
- Surface IndexedDB initialization/write failures with explicit recovery UI. Do not leave an infinite loading screen or display Saved after a failed local write.
- Persist flags and navigation separately from answer synchronization, scoped by session and candidate. Reset in-memory state when sessions change and prevent late work from an old session reaching a new one.
- Model submission as editing → saving → submitting → submitted, with explicit save/submit failure and expired-pending states. Prevent duplicate submissions and freeze the final answer revision set while saving/submitting.
- Drain pending answers before calling submit. A failed drain prevents submission and preserves recoverable state. Offline expiry keeps the attempt locked and queued; confirm with the backend how pre-deadline answers and delayed submission are accepted.
- Add an explicit submit retry path. The current timer expires once, so a failed automatic submission must not depend on a second timer callback.
- Confirm server idempotency and authoritative attempt status/receipt support. Reconcile that status on reload, including reload after submit succeeded but before the response arrived. Keep the local attempt until server success is known.

Acceptance: rapidly changing an answer during an in-flight save retains the newest value; immediate submission includes the last edit; offline submission never produces a false receipt; expired attempts cannot keep editing; reload after submission cannot create an editable duplicate attempt.

## Phase 4 — Connect the live player and desktop services

Replace only ExamScreen's old presentation with the live player container after the adapter and persistence contracts are ready.

- Keep session/question loading and retry screens outside the player. Mount it only after recovery is complete; key attempt state by session.
- Keep `useExamTimer` and the server-provided deadline. Feed remaining time to the header, retain spoken time thresholds, and let the display toggle hide only the visual timer. Audit alignment with the existing server clock helper so client clock skew does not extend an attempt.
- Keep proctoring active while an attempt is active/pending, with one lifecycle owner. Keep examStarted/examSubmitted bridge calls aligned with entry and acknowledged completion; an API failure must not unlock the desktop shell.
- Route gestures through the same controlled navigation and answer callbacks used by keyboard interaction. Define next/previous behavior for Contents and Review; confirmation cycles real single-choice IDs only on a question. Ignore answer gestures while a dialog/settings overlay is open or editing is locked.
- Connect contrast/text size to the existing a11y-profile public API. Implement remaining-time visibility. Do not expose an enabled language action until the host supports an actual locale change.
- Render a final receipt with exam name and server submission timestamp. Provide only an exit/return action supported by the existing workflow; never send a completed student back into the same editable session.

Acceptance: a student can start from exam-day, complete the rich player, submit, and reach an acknowledged receipt without using a demo route.

## Phase 5 — Accessibility and verification

Add meaningful tests for the integration and the persistence hazards, then run the project's required checks:

- Adapter: stable IDs, duplicate labels, restoration, unsupported types, and clear-answer capability.
- Queue/controller: older acknowledgements, final-write-before-submit, failed local storage, offline recovery, expiry retry, duplicate submit, and session isolation.
- Route/player: real candidate/session data, Contents → Question → Review → Confirm → Receipt, cancellation, filters/flags, settings, and error recovery.
- Gesture integration: controlled navigation, checked camera handoff, and suppression during overlays/submission.
- Keyboard/focus: entering questions, returning to filtered contents, modal cancellation, changing views, errors, and receipt. Restore focus predictably and announce navigation/save failures without announcing every timer tick.

Run desktop typecheck, Vitest, boundary checks and their Node fixtures, sync integrity, and production build. Run the relevant web checks for shared changes. Report any unrelated failures separately.

Perform real Electron + NVDA acceptance at large text/high contrast, with long question lists, camera enabled/disabled, network loss/recovery, reload during an attempt, timeout while Options/confirmation is open, and reload after submission. jsdom alone cannot establish that these work.

## Later milestone — Rich question types in live exams

Before enabling each additional type, define its question schema, answer payload, clear semantics, validation, restoration, grading, and accessible input behavior with the backend. Extend domain/contracts/API/queue together. Prefer typed answer variants over the demo's delimiter/JSON strings as an undocumented wire protocol.

Uploads require a real file-transfer lifecycle and durable server file references; persisting only a browser File object or filename is insufficient. Diagram/image question assets need authenticated, reload-safe delivery. Gesture support beyond single-choice needs a separate interaction design.

Release additional types incrementally against contract-backed mocks and integration tests. Do not advertise all demo question types as production-supported after the first migration.

## Delivery sequence

1. Canonical shared player contract and reference layout, with demo compatibility.
2. Question adapter and safe persistence/submission controller.
3. Live route integration, settings, timer, gestures, and receipt.
4. Regression checks and Electron/NVDA acceptance.
5. Separately scoped rich-type backend integration.

Backend decisions needed before claiming the full lifecycle complete: clear-answer transport, late/offline answer acceptance, idempotent submission, and authoritative attempt status/receipt recovery. Mock these explicitly while building; document them as provisional until agreed.
