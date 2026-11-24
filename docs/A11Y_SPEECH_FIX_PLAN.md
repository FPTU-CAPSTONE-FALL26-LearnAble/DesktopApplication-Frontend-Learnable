# Speech and label fixes: delegation plan

This plan comes from an audit on 2026-11-16 of every `announce()` call, live region, entry-focus hook and icon-button label in the desktop renderer. It is split into five work packages. Each one can go to a separate agent and **touches files no other package touches**, apart from the sequenced step at the end of WP5.

## Shared rules (every package)

- **Repositories**
  - Desktop: `D:\Study\2026_Fall\SEP490\DesktopApplication-Frontend-Learnable`. Base branch: `fix/exam-pause-and-dialog-focus` (606d52a).
  - Web: `D:\Study\2026_Fall\SEP490\Web-Frontend-LearnAble`. Base branch: `feat/exam-shells-live-sync` (66e26eb).
- **Branches.** One branch per package, cut from the base branch. Commit on that branch. Do not push or open a PR unless asked.
- **Synced files.** Files under desktop `src/renderer/shared/{ui,a11y,tokens,strings}` that start with `SYNCED FROM learnable-web` must **not** be edited in desktop. Change them in web, then run `npm run sync:ui` in desktop.
- **One speech channel.**
  - Use `announce()` from `@/shared/a11y/announcer`, which writes to the two permanent live regions.
  - Never add Web Speech output. The desktop's opt-in Read aloud speaks live regions by itself.
  - A newly rendered `role="status"` or `role="alert"` is itself an announcement, so don't also `announce()` the same words.
- **Entry speech belongs to focus.** A screen speaks by moving focus to its `h1` or `h2`, with `aria-describedby` for extra context. Use `announce()` only for changes on the same screen.
- **Assertive is for errors and loss of the ability to answer only.**
- **Done means:**
  - Desktop: `npm run check` passes (typecheck, boundaries and tests). Every behaviour change has a test, written with Testing Library queries by role and name.
  - Web: lint, typecheck and `vitest run` pass.

---

## WP1: Live exam entry and a single offline message (desktop, exam-taking routes)

**Files:** `src/renderer/features/exam-taking/routes/BackendAttemptRoute.tsx`, `src/renderer/features/exam-taking/routes/ExamRoute.tsx` and their tests. Optionally a new `src/renderer/features/exam-taking/strings.ts` entry.

1. **The live exam says nothing when it opens.**
   - Problem: `ActiveAttempt` in `BackendAttemptRoute.tsx` renders `ExamAssessmentPlayer` without `focusOnMount` or `entryDescription`, and never sets `document.title`. `ExamRoute.tsx` (around line 75 and line 167) does all three.
   - Fix: match it. Set `document.title` to `vi.exam.pageTitle(title)`, pass `focusOnMount`, and pass an `entryDescription` such as the time remaining (the snapshot has no duration).
   - Test: after the attempt loads, the player's first heading has focus and `document.title` contains the exam name.
2. **Offline is spoken twice.**
   - Problem: `ServiceConnectivity` (mounted above the route by `app/routes/ExamEntryRoute.tsx`) already says the service was interrupted. The route's `sr-only` `role="status"` with `OFFLINE_NOTICE` (around line 249) says nearly the same thing.
   - Note: `ServiceConnectivity` only polls signed status for `admission.schemaVersion === 1`. For other admissions it may never report an outage, so the route notice is still needed there.
   - Rule: **exactly one spoken message per outage.** Speak the route's notice only when the lockdown state does not already report `connectivity !== "connected"`. Get that state through a prop from `ExamEntryRoute`/`ExamRoute`. If that means editing `app/routes/ExamEntryRoute.tsx`, that file is yours too. Do not edit `ServiceConnectivity.tsx` (WP2 owns it).
   - Test: with the lockdown "interrupted" and the attempt offline, only one live region contains outage text.
3. **Nothing says saving has resumed.** When the attempt status leaves `"offline"` for `"saving"` or `"saved"`, announce once (politely) that the connection is back and answers are being sent. Apply the same single-message rule as item 2: stay quiet if `ServiceConnectivity` is showing its "restored" message.
4. **Hard-coded English.** Move the "Remaining time hidden" and "Remaining time shown" text in both routes into `examPlayerStrings` (`features/exam-taking/strings.ts`). Do not remove these announcements; WP5 decides that later.
5. **Triple suspension speech in the older route.**
   - Problem: `ExamRoute.tsx` around line 182 renders `<p role="status">Answering suspended…</p>` while `SuspensionPanel` already alerts.
   - Fix: keep the text visible but drop `role="status"`. The panel owns that speech.

---

## WP2: Suspension and connectivity panels (desktop, app panels)

**Files:** `src/renderer/app/SuspensionPanel.tsx`, `src/renderer/app/ServiceConnectivity.tsx` and their tests.

1. **The suspension alert leaves out the cause.**
   - Problem: the `role="alert"` paragraph (around line 99) only says "Your answers are saved and the exam clock keeps running…". The heading and the reasons list are outside it.
   - Fix: build the alert text from "Answering is suspended." plus each reason's `reasonText`, plus the reassurance. One alert should say what happened and that work is safe. Keep the visible layout. Make the alert visually hidden, or restructure it so the visible text isn't read twice.
   - The alert should re-announce only when the set of reasons changes, not on every state update. Use a key derived from the sorted reasons.
2. **Overlap at 30 seconds offline.**
   - Problem: when the only reason is `service-disconnected`, `ServiceConnectivity`'s "disconnected" status and the suspension alert are spoken together and say the same things.
   - Fix: while the suspension panel is showing `service-disconnected`, `ServiceConnectivity` should keep its banner visible but stay silent. For example, use `aria-live="off"` and no `role`, or render that text outside the live region. "Interrupted" (before 30 seconds) and "restored" stay spoken by `ServiceConnectivity`.
   - Test: a single state change from interrupted to suspended (`service-disconnected`) leaves outage text in exactly one live region.
3. **Redundant attributes.** Remove `aria-live="polite"` where `role="status"` already implies it. This is cosmetic; skip it if it would churn tests.

---

## WP3: Test-day status speech (desktop, exam-day)

**Files:** `src/renderer/features/exam-day/hooks/useTestDayScreen.ts`, `components/TestDayShell.tsx`, `routes/StartExamRoute.tsx`, `routes/ConfirmExamRoute.tsx` and their tests (`routes/routes.test.tsx` and the `*.integration.test.tsx` files).

1. **"The exam is open" is never spoken.**
   - Problem: on Start exam, going from `waitOpen` to `ready` or `starting` changes the `h1` and the message on the same screen. `useTestDayScreen` only announces a changed status when `urgent`, and `useHeadingContext` re-focuses only when `pageTitle` changes.
   - Fix: add an option such as `announceChanges?: boolean` (default false) that politely announces a changed status that isn't urgent. Turn it on for StartExamRoute.
   - Do not turn it on for WaitCheckIn: its ordinary waiting must stay quiet. Polls that only reword the same state must stay silent there (see `announceWhenChanged`).
   - Test: rendering `waitOpen` and then moving the store to `ready` announces `msg30` once.
2. **A failed status check is spoken twice on Confirm exam.**
   - Problem: when `ENTRY_STATUS_FAILED` leaves the machine in `loading` with `error: "load"` on Confirm exam, two messages fire. `TestDayShell` renders `role="alert"` "Exam entry could not be verified…", and ConfirmExam's `useTestDayScreen` (`urgent: loadFailed`) also announces its own error assertively.
   - Fix: make the shell's alert the only voice for that case. Don't pass `urgent` for `error === "load"` when the shell alert is showing, or don't render the shell alert on screens that speak their own load error. Pick one and document it in a comment.
   - Test: in that state, exactly one assertive message is spoken.

---

## WP4: Gesture input speech and labels (desktop, exam-taking gestures)

**Files:** `src/renderer/features/exam-taking/components/GestureIndicator.tsx`, `hooks/useGestureInput.ts`, `gestureActions.ts` and their tests (`BackendAttemptRoute.gesture.test.tsx` only reads these files, so don't edit it unless it fails).

1. **The toggle reads the wrong way round.**
   - Problem: the button's text switches between "Keyboard" and "Gesture" while `aria-pressed={gestureOn}`, so with gestures on it reads "Keyboard, pressed".
   - Fix: give it a fixed name such as "Gesture input" (add a string under `vi.exam.gesture` only if that key is not synced; otherwise use a local constant) and keep `aria-pressed`. The visible text can stay as-is only if `aria-label` gives the fixed name.
2. **Turning gestures off is silent.** Turning them on announces "Camera on". Have `stop()`, when called from `toggle`, announce the keyboard-mode text (`vi.exam.gesture.cameraOff` or the keyboard label). Don't announce on unmount.
3. **Multiple-response gestures don't say which option changed.**
   - Problem: `applyGestureAction` only announces "N options selected".
   - Fix: announce `vi.announce.answerSelected(letter)` or `answerDeselected(letter)` followed by the count, in one `announce()` call. Calling twice overwrites the first.
   - Test: toggling B on and then off speaks "Selected B, 1 option selected", then "Deselected B, No options selected" (exact punctuation is your call).

---

## WP5: Player controls (web first, then desktop sync)

**Web files:** `src/shared/ui/patterns/exam/AssessmentPlayerOptions.tsx`, `AssessmentPlayerContrastOptions.tsx`, `AssessmentPlayerTextSizeOptions.tsx`, `AssessmentPlayerFooter.tsx` and their tests or stories in the web repo.

1. **Remaining-time toggle.** Add `aria-pressed={selectedSetting === "remainingTime"}` to the remaining-time button. The pressed state is then spoken natively when the button is activated or focused.
2. **Contrast and Text size radio groups.**
   - Make each `role="radiogroup"` follow the radio pattern:
     - Only the checked option has `tabIndex={0}`; the others have `-1`.
     - Arrow Up/Left and Down/Right move focus and select, wrapping at the ends.
     - Home and End go to the first and last option.
   - Focus stays inside the Options dialog. Escape behaviour is unchanged.
3. **Footer.**
   - The question strip `div` with `aria-label={strings.questionNavigation}` needs `role="group"`, or should become a `<ul>`/`<li>` list, so the name is spoken.
   - Remove `tabIndex={0}` from the Previous/Next `nav`; it is an empty Tab stop.
4. Commit in web.

**Desktop follow-up.** Do this **only after WP1 is merged** into the desktop branch, because it touches the same route files.

1. In desktop, run `npm run sync:ui` and check that `.ui-sync.json` points at the new web commit.
2. With `aria-pressed` in place, remove the route-level "Remaining time hidden/shown" `announce()` calls from `BackendAttemptRoute.tsx` and `ExamRoute.tsx`, and their strings from WP1.
3. Update the tests that asserted those announcements so they assert `aria-pressed` instead.
4. Run `npm run check`.

---

## Order and parallelism

| Package | Repo | Can start now | Conflicts with |
|---|---|---|---|
| WP1 | desktop | yes | WP5 desktop follow-up (run that afterwards) |
| WP2 | desktop | yes | none |
| WP3 | desktop | yes | none |
| WP4 | desktop | yes | none |
| WP5 web | web | yes | none |
| WP5 desktop follow-up | desktop | after WP1 and WP5 web | WP1 |

WP1–WP4 and the web part of WP5 can run at the same time. Merge WP1–WP4 into one integration branch, then do the WP5 desktop follow-up on top.

## Out of scope / known minor items

- `vi.announce.questionChanged`, `pageLoaded`, `saved` and `saving` are unused on desktop. They come from web, so leave them.
- Device check speech is correct (one message per step plus focus on the step heading). Don't touch it.
- A manual pass with NVDA and with Read aloud on, after everything is merged, is still needed. Tests cannot prove what is actually heard.
