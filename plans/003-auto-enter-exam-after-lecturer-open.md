# Plan 003 — Automatically enter the exam after the lecturer opens it

Status: FRONTEND + MOCK IMPLEMENTED — automated checks and native Electron happy path verified; real backend and NVDA acceptance pending.
Priority: P1. Effort: M. Risk: medium (exam admission, deadlines and asynchronous state).
Planned at: commit `1e46b10`, branch `feat/test-day-flow`, 2026-10-31, including the existing uncommitted work in this checkout.
Repository: `D:/Study/2026_Fall/SEP490/DesktopApplication-Frontend-Learnable`.
Dependency: retain the live player, persistence and submission behavior implemented under Plan 002.

## Implementation record — 2026-10-31

- The controller automatically admits after both device-report acknowledgement and lecturer opening. Concurrent triggers share one admission; generation guards reject late responses after cancellation, sign-out, enrollment changes or disposal. Admission remains acknowledgement-based, with an explicit recovery state and status reconciliation before another start request.
- The waiting route has no normal Start/Open action or scheduled-opening countdown. Waiting/opening footers are disabled; only recovery offers **Retry connection**. Existing routes, device confirmation, player, answer recovery and submission behavior remain intact.
- MSW opening is an explicit lecturer action, independent of `shiftStart`. Its start handler retains the original session/deadline. The development toolbar exposes **Simulate lecturer opening** on device-check/waiting screens; it is hidden when MSW is disabled and excluded from production. Status requests bypass stale cache.
- Verification: **48 Vitest files / 367 tests pass**, TypeScript passes, boundary CLI passes for 234 source files, all 9 boundary-checker fixtures pass, UI sync integrity passes, production build passes and whitespace checks pass. Production renderer assets exclude the simulation control. Reports are in the parent workspace's `artifacts/auto-entry-full-tests.json` and `artifacts/auto-entry-build.log`.
- Native Electron check against MSW: the user signed in and completed device checks; the app waited with a disabled footer. Triggering the mock lecturer action showed opening, then automatically navigated to `/thi/phien-thi-demo` without a student Start click. The existing four answers were restored; gesture mode and camera-on status carried into the player. Evidence: parent workspace `artifacts/auto-entry-waiting.png`, `artifacts/auto-entry-exam.png` and `artifacts/auto-entry-exam-ax.txt`. The active exam and saved answers were left intact.
- Remaining acceptance: authenticated lecturer/backend opening, atomic/idempotent session creation, real backend reconnect/cancellation races, packaged integration and NVDA speech/focus verification. No lecturer service or production backend was implemented here. Native happy-path evidence does not certify these remaining checks.

The baseline descriptions below document the pre-change implementation; the phase instructions are retained as the design and regression checklist.

## Intended student experience

1. The student signs in, confirms the exam and is checked in as today.
2. They complete the camera/audio checks. Successfully reporting those results to the server is part of completing device check.
3. If the lecturer has not opened the exam, show **Waiting for your lecturer to open the exam**. No enabled Start/Open exam action appears.
4. When the backend reports that the lecturer has opened this student's exam, automatically establish or recover the student's exam session and navigate to `/thi/:sessionId`.
5. If the lecturer opened it before device checks finished, automatically enter immediately after the device-check report succeeds. Do not introduce an artificial waiting period.
6. During admission, show **Opening your exam…** with a disabled action/status. On a recoverable error, explain it and offer **Retry connection**; retry is an exception path, not a required normal-flow step.

The existing device-check confirmation/Continue interactions remain. This change removes the separate student **Start exam** confirmation after device checks. It does not change answering, autosave, submission or camera consent.

## Planning baseline and important distinctions

All paths below are relative to the repository root.

- `src/renderer/features/exam-day/machine/testDayMachine.ts`: pure reducer. `DEVICES_DONE` chooses `ready` if `context.status.examOpen`, otherwise `waitOpen`. `EXAM_OPENED` moves `waitOpen` to `ready`. `START_PRESSED` moves `ready` to `starting`; `START_OK` enters `inExam`. `deviceResult` prevents skipping device checks on fresh entry. Existing `inProgress` resume is an exception and must remain supported.
- `src/renderer/features/exam-day/machine/controller.ts`: owns HTTP and realtime subscription. Currently its event callback only dispatches events; `devicesDone()` only reports and dispatches; public `start()` explicitly calls `startEnrollment()`. This is the correct owner for automatic admission, rather than a component mount effect.
- `src/renderer/features/exam-day/routes/StartExamRoute.tsx`: shows waiting/ready states and calls `testDayController.start()` from its enabled Start exam footer. Copy promises scheduled opening and that the timer starts on a button press.
- `src/renderer/features/exam-day/guard.tsx`: maps waiting/ready/starting to `/bat-dau-thi` and `inExam` to `/thi/:sessionId`. It already uses route replacement.
- `src/renderer/features/exam-day/routes/DevicesRoute.tsx`: reports successful checks, disables the footer during checks/reporting and guards duplicate in-flight reports. Preserve those recent changes.
- `src/renderer/features/exam-day/runtime.ts`: remembers admitted sessions and announces successful start on `starting → inExam`. Keep acknowledgement-based notification and resume behavior; update click-specific comments/copy.
- `src/renderer/lib/realtime/enrollmentEvents.ts`: supports WebSocket, catch-up fetching and polling fallback. `EXAM_OPENED` currently carries only an event type. Polling derives it from `examOpen: false → true`; it does not emit an event for every enrollment status change.
- `src/renderer/api/testDay.ts`: HTTP adapters for enrollment status, device check and `/start`. These contracts currently run against MSW and have not been verified against a production backend.
- `src/renderer/mocks/testDay.ts`: `snapshot()` currently calculates `examOpen` from `now >= shiftStart`, and schedules `EXAM_OPENED` for the shift start. That simulates scheduled opening, **not lecturer-controlled opening**. Its `/start` mock already retains a single session using `startedSessionId ??=`.

Current transition excerpts for the executor's drift check:

```ts
// machine/testDayMachine.ts
case "waitOpen":
  if (event.type === "EXAM_OPENED") return at("ready", context);
// controller.ts
dispatch({ type: "DEVICES_DONE", result, flagged });
// StartExamRoute.tsx
onPress: () => void testDayController.start()
```

Use existing React/TypeScript, Zustand stores, pure reducer + async controller/ports, Zod transport validation, `TestDayShell`, `TestDayFooter` and `useTestDayScreen`. Match `machine/controller.test.ts`'s injected API/events/clock fixtures. Do not import feature internals across packages. Preserve native disabled footer behavior, 14px step labels, theme/text-scale settings and route focus support.

## Backend contract to agree before production acceptance

Reuse existing student-facing shapes where possible:

- `GET /api/v1/exam-enrollments/:id`: `examOpen` must mean the lecturer/backend has authorized opening for the student's assigned exam/enrollment. Scheduled time or a client countdown alone is not permission. The backend defines the opening scope (exam, room, shift or individual enrollment) and publishes the effective flag to each affected student.
- `EXAM_OPENED`: a notification to update/reconcile state. `/start` remains the authorization gate. WebSocket subscription and polling must be authenticated and scoped to the current enrollment.
- `POST /api/v1/exam-enrollments/:id/device-check`: must succeed before new admission. No-camera continuation remains allowed under the existing flagged-session policy; an unconfirmed audio check still blocks completion.
- `POST /api/v1/exam-enrollments/:id/start`: invoked automatically by the desktop. Atomically require the correct candidate/enrollment, check-in, accepted device results, lecturer opening, and a non-ended/non-cancelled attempt. Return the existing `ExamSession` including its real ID and authoritative `endsAt`.
- Make `/start` idempotent per candidate/enrollment: concurrent calls, reloads and retries return the original session/deadline rather than create another attempt or reset its time. This is separate from the submission idempotency contract.
- After a lost `/start` response, enrollment status must authoritatively return `inProgress` with a valid `sessionId`. Recover it before attempting another start. Do not rely solely on polling event differences: the current event adapter does not emit a general `inProgress` change.
- Preserve server deadline policy. Do not synthesize a fresh duration on reconnect or infer a new deadline from lecturer notification arrival. Any change to when the shared exam clock begins is a separate backend/product decision.

The lecturer's authenticated Open exam endpoint/UI is outside this desktop repo. Document that integration dependency; do not substitute an unauthenticated browser event or a local clock check and call it lecturer opening.

## Phase 1 — Centralize automatic admission in the controller

Files: `machine/controller.ts`, `machine/testDayMachine.ts`, `machine/types.ts` and their existing tests under `src/renderer/features/exam-day/`.

1. Keep `ready` as an internal, transient eligibility state. Replace click-specific `START_PRESSED` with `START_REQUESTED`, updating consumers/tests. Add a distinct `startError` step so a failure cannot immediately re-trigger automatic start just because eligibility remains true.
2. Add one controller-owned admission helper. Invoke it after successful device reporting, authoritative status reconciliation, and realtime dispatch. It checks the latest state: the selected enrollment still matches, step is `ready`, a device result exists, check-in is valid, `examOpen` is true and the enrollment is not ended/cancelled.
3. Coalesce automatic checks after the current event turn before reading state. An opening and terminal event delivered in one polling batch must not start admission before the terminal event is applied. Keep side effects out of the reducer.
4. Dispatch `START_REQUESTED` synchronously before awaiting HTTP. Hold one admission operation per active flow/enrollment, covering both reconciliation and POST. Repeated events, polling results, device callbacks and retries must not send concurrent starts.
5. Capture a flow generation and enrollment identity. Invalidate pending work on sign-out, selection change, cancellation, shift end or disposal. Check both before dispatching late success/error; an old response must never reopen the flow or navigate another candidate into an exam. An aborted request may already have succeeded server-side, so aborting alone is insufficient.
6. Recover ambiguous start failures by fetching authoritative enrollment status. Accept a valid existing `inProgress/sessionId` without another POST. Closed exams return to `waitOpen`; terminal status goes to `ended`; unavailable/contradictory status goes to `startError` and retains recovery context. Support this reconciliation in the reducer while admission is pending.
7. Expose `retryStart()` for the error action. Reconcile status first, then reattempt only if confirmed eligible. Do not add an unbounded effect/retry loop, especially for repeated HTTP 409 responses. A renewed authoritative closed → open transition can trigger a fresh automatic attempt; normal request failures can use explicit recovery.
8. Keep `/thi/:sessionId` entry and desktop exam-start notification behind a validated session response or authoritative resume status. Preserve the checked device result for the live player's gesture handoff.

Verification: `npm test -- src/renderer/features/exam-day/machine/controller.test.ts src/renderer/features/exam-day/machine/testDayMachine.test.ts` — all tests pass, including new automatic transitions and error cases. `npm run typecheck` — exit 0.

## Phase 2 — Turn the start page into waiting/opening/recovery presentation

Files: `routes/StartExamRoute.tsx`, `strings.ts`, `guard.tsx`, `runtime.ts`, `index.ts` only if public exports change, plus `routes/routes.test.tsx`, `guard.test.tsx`, `runtime.test.ts` in `features/exam-day`.

1. Keep `/bat-dau-thi` as the pre-exam waiting/opening route to avoid unnecessary route renaming. Map `startError` there as well. `ready` must not render an enabled Start exam button or a Ctrl+Enter admission handler.
2. Show clear states: waiting for lecturer; opening automatically; connection/start recovery. Waiting/opening footers are natively disabled. Only an error exposes Retry connection, calling `retryStart()`.
3. Remove promises that the exam opens at the scheduled shift time, that a countdown reaching zero grants access, and that the timer begins when the student presses Start. Remove/replace the `Opens in` countdown and spoken opening countdown; the scheduled time may remain clearly labelled as schedule information, without authorizing entry.
4. Suggested copy: "Your devices are ready. You will enter automatically when your lecturer opens the exam." On admission: "The exam is open. Opening your exam…" On failure: "We could not confirm your exam session. Check your connection and retry."
5. Announce meaningful state changes once. Keep waiting/status updates accessible, preserve Ctrl+5 repeat, and focus the live player's heading on arrival. Do not announce every elapsed second or briefly show a misleading ready-to-click state.
6. Preserve the existing successful-start announcement and resume store. Update comments saying the student clicked Start. Do not announce a new start or restart the deadline when recovering an existing session.

Verification: `npm test -- src/renderer/features/exam-day/routes/routes.test.tsx src/renderer/features/exam-day/guard.test.tsx src/renderer/features/exam-day/runtime.test.ts` — all pass. Assert no enabled normal-path Start/Open action and no Ctrl+Enter bypass while waiting/opening.

## Phase 3 — Align mocks, HTTP recovery and realtime scenarios

Files: `src/renderer/mocks/testDay.ts`; add `src/renderer/mocks/testDay.test.ts` if needed; `src/renderer/api/testDay.ts`; relevant `src/renderer/lib/realtime/enrollmentEvents.test.ts` tests. Update contract comments in `src/shared/contracts/exam-day.ts` / `src/shared/domain/enrollment.ts` only where they still promise scheduled auto-opening. Do not invent a new wire field without agreement.

1. Model mock lecturer opening explicitly, independently from `shiftStart`. Provide a developer/test-only opening control or deterministic fixture operation. It must update the status GET and send the matching enrollment event. Keep the scenario controllable without waiting for a real clock boundary; no production student control may open an exam.
2. Cover opening after devices finish, already open before devices finish, lost socket/poll catch-up, failed start, dropped start response with an existing session, cancellation and shift expiry. Preserve other auth/device/submission mock behavior and the existing single-session `/start` mock.
3. Fetch authoritative enrollment status without stale cache for admission/recovery (`cache: "no-store"` in the HTTP adapter). Preserve server-clock synchronization and the existing authenticated client/validators.
4. Keep the current WebSocket fallback architecture. Reuse it for opening events; do not create a second socket or poller per route. Clear subscriptions and any admission scheduling on disposal/sign-out.

Verification: run the new mock tests and `npm test -- src/renderer/lib/realtime/enrollmentEvents.test.ts src/renderer/features/exam-day/machine/controller.test.ts`; all pass. Confirm the manual opening fixture does not require the scheduled shift-start timer.

## Phase 4 — Regression and acceptance

Required scenario matrix:

| Scenario | Expected |
| --- | --- |
| Devices reported, lecturer has not opened | Stay on waiting route; zero start requests |
| Lecturer opens after checks | Exactly one start request; acknowledged session routes automatically to the live player |
| Opening arrives during camera/audio checks or pending report | Do not start yet; start once after successful report |
| Lecturer already opened before checks finish | Enter automatically as soon as reporting succeeds |
| Device report fails | Stay on device checks; retry report; no admission until acknowledged |
| Duplicate opening events / poll catch-up / repeated device callbacks | One active admission request |
| Opening and cancellation/shift end arrive together | Terminal state wins; no automatic entry |
| Sign-out, cancellation or enrollment change during admission | Ignore late response and retain the current flow's route |
| Start succeeded but response was lost | GET status recovers original session; no fresh deadline or duplicate attempt |
| Offline / unavailable status / 409 | Visible waiting/recovery state; no busy loop or false entry; retry reconciles first |
| Reload while waiting | Rebuild from server; retain the existing requirement to rerun device checks in a fresh app run |
| Reload after admission | Resume the existing session and persisted answers/flags; do not start another exam |
| Invalid/missing session ID on an in-progress response | Remain in recovery; never construct or guess an exam route |

Commands from this repository:

```powershell
npm run typecheck
npm test
npm run check:boundaries
node --test scripts/check-boundaries.test.mjs
npm run sync:check
npm run build
git diff --check
```

Expected: all exit 0, all tests pass, no new boundary violations, synchronized UI unchanged. Existing secure-storage tests may require the established outside-sandbox test invocation. No shared web UI change is planned; if one becomes necessary, edit its canonical web source and synchronize rather than hand-editing desktop's synced subtree. Report existing unrelated failures separately.

Perform a real Electron test with a controllable lecturer-opening mock, then the agreed backend: complete device checks, wait, trigger opening, observe automatic route replacement and focus, disconnect/reconnect, and test late opening/cancellation. Verify NVDA announces waiting/opening and the arriving exam heading without speech spam. Packaged backend and physical-device acceptance are separate from mocked/jsdom tests and must be reported honestly.

## Scope boundaries, drift and handoff

Only modify the implementation/test paths named in the phases, this plan/index, and the exam-day flow paragraph in `README.md` if needed. Preserve existing unrelated dirty work, including the player, autosave migration recovery, step-label typography and disabled-button changes. Work on the current branch unless the user asks otherwise; no commit, push or deployment is authorized by this planning request.

Do not modify the question player, answer API, submission controller, IndexedDB format, secure token storage, camera permissions, shared primitive styling or lecturer applications as part of this change. The new admission gate depends on the existing frontend work, but does not require repeating or rewriting it.

Before execution, inspect `git diff --stat 1e46b10..HEAD -- src/renderer/features/exam-day src/renderer/api/testDay.ts src/renderer/mocks/testDay.ts src/renderer/lib/realtime src/shared/contracts/exam-day.ts` **and** the current uncommitted diff. The plan was written against dirty files; the commit comparison alone is not a complete baseline. Compare the excerpts before proceeding.

Report a mismatch rather than guessing if the backend opening flag is merely scheduled time, `/start` cannot return the same existing attempt, or session ownership/deadline semantics differ. Frontend/mock phases can proceed against the explicit provisional contract, but production acceptance cannot be marked complete without those guarantees. If actual desired behavior is for the lecturer to create every session directly, rather than desktop automatically calling `/start`, revise the transport/recovery plan first.

Done means: no normal Start/Open click is needed after checks; admission waits for both successful device reporting and server-authorized lecturer opening; concurrent/stale events cannot duplicate or redirect admission; recovery preserves the original attempt/deadline; relevant tests/checks pass; mock versus native/backend acceptance is recorded separately.
