# Desktop and backend contract alignment

Status: ready-for-agent
Published: 2026-11-06
Projects: LearnAble Desktop and LearnAble backend
Test seams: confirmed by the user on 2026-11-06

## Problem Statement

A student must be able to sign in, enter the correct exam, save answers, and recover the same attempt after a connection failure or app restart. The desktop and backend currently use different request fields, response shapes, routes, identities, and attempt states. They cannot complete these actions together without changes.

The desktop tests use simulated responses that match the desktop's assumptions. Those tests pass, but they do not prove compatibility with the current backend. A successful demo can therefore hide failures in real sign-in, exam entry, answer saving, and submission.

The most serious gaps are:

- Desktop login sends `email`, while backend login requires `identifier`. Desktop expects a bare `token` and `user`; backend returns an `ApiResponse<T>` envelope containing access-token details and exposes the current user separately.
- Desktop uses enrollment/session routes. Backend exposes schedule/attempt routes and separates attendance, entry eligibility, and attempt progress.
- Desktop saves one selected option with a timestamp. Backend requires a stable operation ID and numeric answer revisions.
- Desktop recovers answers from local storage without merging the server's saved answers and revisions.
- Desktop submission uses a header-only idempotency key and expects a timestamp. Backend requires an operation ID in the request body and returns a receipt with final-answer outcomes.
- A rejected save can also cause the backend to finalize an attempt at its deadline. Desktop can keep retrying the save without retrieving that completed attempt's receipt.

Production protected admission is also incomplete, but this is a documented dependency. It must not be bypassed to make the ordinary HTTP integration appear complete.

## Solution

Make the desktop use the backend's existing authenticated exam contracts. Keep transport details inside desktop adapters so that screens do not need to know backend field names, response envelopes, or retry rules.

Give the attempt module one coherent responsibility: load the server attempt, merge pending local work, save durable operations, recover their results, and retrieve the authoritative submission receipt. Keep the same attempt identity and deadline throughout recovery.

Verify the desktop HTTP adapter against responses produced by the backend test host. Use focused tests at the existing persistence seams for crash, migration, and retry cases. Keep simulated UI tests, but make their wire responses follow the verified backend contract.

Deliver the work in this order:

1. Establish provider-produced contract cases and connect sign-in and current-user retrieval.
2. Connect schedule listing, entry status, and existing-attempt recovery.
3. Connect answer hydration, durable revisioned saves, submission, and terminal-state reconciliation.
4. Complete the cross-project compatibility gate and update the simulated backend.

This spec enables ordinary HTTP contract compatibility. It does not claim that production protected entry is available before its existing signing and control dependencies are delivered.

## Scope contract

The user confirmed this scope on 2026-11-06 before application implementation.

| Area | Included | Explicit limit |
| --- | --- | --- |
| Completion | Desktop HTTP adapters verified against backend test-host responses, plus the agreed UI/controller and persistence tests | A protected production exam flow, deployment, and production readiness are not completion criteria |
| Desktop | The ten ticketed sign-in, schedule, entry, answer, submission and recovery behaviors | No general redesign, new question experiences, or new recovery/admin tools |
| Backend | Test code and test fixtures only, against existing production behavior | No production fixes, new response data, routes, configuration, dependencies, schema or migrations |
| Missing details | Keep labels and display Unknown until existing authorized data provides a value | No inferred duration, fabricated metadata, or new backend fields |
| Devices | One active desktop in the first stage | Multiple-device workflows, handover, exclusive-device guarantees and server locks are deferred |
| Old answer records | Migrate only when account, attempt and question identity can be verified | Preserve unverifiable records without replay; no guessed conversion, manual remapping, export tools or recovery dashboard |
| Unsupported papers | Detect before editing and explain the unsupported paper | Detection can occur after attempt creation; the attempt and running deadline remain unchanged |

### Stop conditions

- Report a blocker if a ticket requires a backend change beyond tests or needs an absent backend capability. Do not work around it by fabricating provider responses.
- Preserve unresolved local work rather than guess an identity mapping, silently overwrite accepted answers, or claim an uncertain save succeeded.
- A missing display value is handled by Unknown, not by widening backend scope.
- An unsupported paper is handled by the agreed blocked-editing state. Do not cancel, reset the deadline, or create a replacement attempt.
- Failure to complete protected production entry is the documented separate dependency, not permission to weaken signing or implement the issuer.
- Scope approval settles these documentation decisions. It does not start application implementation.

## User Stories

1. As a student, I want to sign in with the identifier accepted by the backend, so that I can use my account in the desktop app.
2. As a student, I want invalid credentials to produce a clear sign-in failure, so that I can correct my input.
3. As a student, I want the app to retrieve my authenticated identity, so that it shows the correct account and scopes my saved work correctly.
4. As a student, I want my token to remain in protected storage, so that sign-in does not expose it through ordinary browser storage.
5. As a student, I want an expired session to require valid authentication, so that the app does not treat stored profile details as proof of access.
6. As a student, I want reauthentication to retain pending exam work, so that a session failure does not delete answers.
7. As a student, I want to see my authorized exam schedules, so that I can select the correct exam.
8. As a student, I want schedule pagination to be handled correctly, so that a scheduled exam is not silently omitted.
9. As a student, I want exam times to retain their correct meaning, so that the app does not let me enter based on an incorrect date or local clock.
10. As a student, I want my attendance state to come from the backend, so that the app does not claim that an invigilator has checked me in when that has not happened.
11. As a student, I want the app to distinguish scheduled start time from lecturer opening, so that the exam does not start before it is authorized.
12. As a student, I want device readiness to remain distinct from server entry permission, so that passing a local check does not grant exam access.
13. As a student, I want the app to use the backend's entry decision, so that it explains whether I must wait, can start, or cannot enter.
14. As a student, I want automatic entry to use the selected schedule, so that I receive the correct attempt after all existing prerequisites succeed.
15. As a student, I want a lost start response to recover my existing attempt, so that retrying does not create a second attempt.
16. As a student, I want to resume an existing attempt after the new-entry cutoff when the backend permits it, so that an app restart does not incorrectly exclude me.
17. As a student, I want cancelled, closed, unavailable, and checked-out states to stop entry correctly, so that the app does not offer an action the backend will reject.
18. As a student, I want the question and option identities to remain stable during an attempt, so that an answer is saved against the correct question.
19. As a student, I want unsupported question types to be identified before editing, so that the app does not silently convert or lose an answer.
20. As a student, I want previously accepted server answers to appear when I resume, so that a missing local cache does not make saved work look empty.
21. As a student, I want unsent local edits to survive recovery, so that loading a server snapshot does not overwrite work that has not yet reached the server.
22. As a student, I want saved work to remain separate for each account and attempt, so that one student's answers do not appear in another attempt.
23. As a student, I want a save to be marked accepted only after a valid acknowledgment, so that the app does not report an unsaved answer as saved.
24. As a student, I want a newer edit to remain pending when an older save completes, so that an old acknowledgment does not hide unsaved changes.
25. As a student, I want a lost save response to be reconciled, so that retrying does not create a different operation for the same uncertain request.
26. As a student, I want revision conflicts to trigger recovery, so that the app does not overwrite accepted answers without checking the server state.
27. As a student, I want pending operations to survive an app restart, so that recovery can identify what the server has already accepted.
28. As a student, I want local-storage failures to remain visible, so that I know when the app cannot safely preserve my work.
29. As a student, I want the original server deadline to remain in effect during recovery, so that a restart does not add or remove exam time.
30. As a student, I want submission retries to use the same recorded operation, so that a lost response does not cause a different submission request.
31. As a student, I want the app to retrieve the server's submission receipt, so that it can confirm the actual result.
32. As a student, I want a deadline-finalized attempt to recover its receipt even if a late answer is rejected, so that the app does not remain stuck in a save-retry loop.
33. As a student, I want unapplied late answers to remain distinguishable from accepted answers, so that the app does not claim that the server accepted them.
34. As a student, I want temporary connection failures to retain pending work, so that I can recover when the connection returns.
35. As a student, I want completed attempts to remain closed for editing, so that recovery does not reopen a submitted exam.
36. As an invigilator, I want student entry to respect the backend's attendance and opening decisions, so that the desktop follows the room's authorized state.
37. As an invigilator, I want emergency restriction release to remain separate from submission, so that an exit does not become a false completion record.
38. As a maintainer, I want one place to decode response envelopes and stable error codes, so that screens do not repeat transport rules.
39. As a maintainer, I want desktop contract tests to consume backend-produced cases, so that incompatible changes fail before release.
40. As a maintainer, I want simulated responses to use the verified wire contract, so that UI tests remain useful without approving a different protocol.
41. As a maintainer, I want regression tests for crash, conflict, response loss, and deadline finalization, so that recovery remains correct as both projects change.
42. As a maintainer, I want production signing dependencies to remain explicit, so that passing HTTP tests is not mistaken for production admission acceptance.

## Implementation Decisions

- Keep the current desktop package ownership and Electron process isolation. Renderer adapters own ordinary HTTP requests. Main owns protected storage, restriction state, and verification of signed authority.
- Keep the backend's existing HTTP, application, and persistence responsibilities. Preserve its response envelope, explicit model mapping, dependency direction, JWT authentication, and role and ownership checks. Do not add new architecture projects or a general mediation framework.
- Backend changes are limited to test code and test fixtures. Do not change backend production code, DTOs/projections, routes, business rules, authorization, persistence/schema/migrations, project/dependency files, or application/build/deployment configuration. If a required backend capability is absent, report the specific blocker. Do not change the backend or fabricate provider success.
- Adapt desktop wire contracts and adapters to the existing backend contract. The earlier permission for additive backend response/projection extensions is withdrawn.
- Decode `ApiResponse<T>` at the desktop transport seam. Validate its data before mapping it to desktop domain values. Preserve stable error codes and HTTP status. Do not present validation, authorization, revision conflict, and network failures as interchangeable server errors.
- Keep desktop domain values separate from HTTP models and persistence entities. Do not share database entities with the desktop or spread transport mapping across views.
- Send login credentials as `identifier` and `password`. Map the access token and expiry explicitly. Retrieve the authenticated current user through `GET /auth/me`; validate the student role and map the user identity before publishing authenticated state.
- Preserve serialized authentication and protected token persistence. Stored profile metadata alone must not authenticate a session. Storage failure must prevent a false successful login. Do not add plaintext fallback storage for access or refresh tokens.
- Handle expired or invalid authentication through the existing authentication flow without discarding pending answers. A new automatic refresh-token lifecycle is not required by this spec. A refresh token must not be retained in renderer persistence merely because the login response contains it.
- Use `GET /me/exam-schedules` for authorized schedule discovery. Respect its pagination and explicit time-range query. Preserve timestamp offsets and the established date-selection behavior; do not invent a new institution timezone or infer lecturer opening from the scheduled time.
- The first stage supports one active desktop for taking and recovering an attempt. Multiple-device workflows and server-enforced exclusive-device locking are outside scope. This is a supported-use limit, not a guarantee that the existing backend rejects another desktop. Do not add device leases, handover, or concurrent-edit merging.
- Preserve schedule ID, enrollment ID, and attempt ID as distinct domain identities. Route operations with the identity the backend requires. Do not substitute an enrollment ID for a schedule ID.
- Use `GET /me/exam-schedules/{scheduleId}/entry-status` as the authoritative entry read. Translate entry, attendance, and attempt state deliberately. Preserve the server's decision about waiting, starting, resuming, submission, and unavailability.
- Keep device readiness local unless and until an authenticated server reporting contract exists. Local readiness can block client entry, but cannot grant server permission. Do not manufacture a successful remote device-check response or continue calling an absent endpoint as a prerequisite.
- Use the existing status-read seam for polling. Do not require the provisional enrollment WebSocket route. Keep lecturer opening and check-in authoritative on the server.
- Preserve automatic entry after the existing prerequisites succeed. Use `POST /me/exam-schedules/{scheduleId}/attempt` for ordinary attempt start and `GET /me/exam-schedules/{scheduleId}/attempt` to locate an existing attempt. Reconcile uncertain creation against that same schedule; do not create a replacement attempt.
- Do not bypass protected admission to expose this ordinary start flow in production. Exercise ordinary contracts through the confirmed test seam while production entry remains blocked by its documented dependencies.
- Load the complete attempt through `GET /exam-attempts/{attemptId}`. Validate and retain its question snapshot, saved answers, numeric revisions, operation identities, status, deadline, server time, and receipt. Do not require a separate questions route that the backend does not expose.
- Source displayed metadata only from existing authorized server data. The schedule response lacks subject code/name and duration; enrollment identity comes from entry status, and duration comes from the attempt. Do not add backend fields, infer duration from shift length, or fabricate values. Keep the detail labels visible and display the exact text Unknown for missing subject code/name, duration, or other unavailable exam metadata. Replace Unknown only when an existing authorized response provides the real value. Unknown is a display label, not a fabricated numeric value or outgoing request field.
- Keep the current single-choice player scope. Validate the full paper before enabling editing. Reject unsupported Multiple or Essay questions with a clear unsupported-paper state; do not silently drop them or coerce them to Single. The user accepts that this check occurs after attempt creation, with its deadline running. Preserve that attempt and deadline; cancellation, reset, replacement attempts and new preview endpoints are outside scope. Adding other question experiences is separate work.
- Put snapshot hydration, local/server merge, pending-operation persistence, save acknowledgments, submission, and reconciliation behind one attempt module. Screens supply answer selections and consume observable attempt state; they do not construct revision protocols.
- Keep accepted server revision numbers separate from local edit identities. Record the immutable operation ID, request payload, question identity, base revision, and new revision durably before sending a save. Use `PUT /exam-attempts/{attemptId}/answers/{attemptQuestionId}` and the backend's answer payload.
- Do not infer numeric server revisions from existing local UUID values. During recovery or storage migration, establish the server baseline first. Retain pending local selections and old records until their association and operation outcome are known.
- An acknowledgment may mark only the matching operation and revision accepted. A newer local edit remains pending. Before a successor save, reconcile any uncertain predecessor; do not generate a fresh operation ID for a retry of an unchanged uncertain request.
- Migrate only legacy records with verified account, attempt and question matches and reconciled operation outcomes. Preserve unverifiable records without replay and show a recovery problem. Manual remapping, guessed conversion, export tools and recovery dashboards are outside scope.
- Merge server answers with pending local operations before enabling editing. When local storage is empty, restore server selections. When local state is older or conflicts with the server, preserve pending work and reconcile rather than silently choosing a last writer.
- Use the existing `POST /exam-attempts/{attemptId}/operations/status` contract when recovering uncertain operation outcomes. Do not treat an absent response as proof that a write failed.
- Submit through `POST /exam-attempts/{attemptId}/submit` with a durable body operation ID and the backend's final-answer payload. A header-only idempotency key is insufficient. Replay the same immutable submission request when its outcome is uncertain.
- Process final-answer outcomes and the authoritative receipt. Never report unapplied final answers as accepted. Ordinary JSON receipts can establish the backend attempt outcome; they cannot authorize main to release restrictions.
- Reconcile terminal state after expiry or a terminal save rejection even when submission POST has not started. In particular, handle `DEADLINE_REACHED`, `ATTEMPT_FINALIZED`, and `ANSWER_REVISION_CONFLICT` according to their different meanings. Do not retry a permanently rejected save forever.
- Preserve pending work, original attempt identity, and original deadline through disconnection, reauthentication, restart, suspension, and emergency release. A local interruption or released restriction does not mean that the server submitted the attempt.
- Preserve the existing signed-authority decisions. Do not map enrollment, session, and attempt identities into signed documents by assumption. Production issuer ownership and signed identity binding remain explicit integration dependencies.

## Testing Decisions

- The user confirmed the main test seam: the desktop HTTP adapter exercised against backend test-host responses. Use focused existing persistence seams for crash and retry cases. These are deliberate supplements, not a reason to add a separate test interface to each helper.
- Test externally visible behavior: outgoing requests, decoded responses, recovered selections, authoritative status, accepted revisions, pending work, and receipts. Do not make tests depend on private method order or mirror the implementation.
- Use the backend's existing API test-host approach to produce representative HTTP cases. Ensure the cases include actual route, status, headers where relevant, response envelope, enum serialization, and body. Run desktop adapter tests against those cases. A manually rewritten copy of the desktop's own mock is not provider evidence.
- Validate provider cases in the same compatibility workflow that consumes them. Backend contract drift must cause a failing check until the desktop and simulated responses align. Do not leave an unverified fixture export as a permanent snapshot.
- Begin with login and current-user retrieval. Cover valid student sign-in, invalid identifier or password, non-student identity, malformed success payload, expired or invalid token, and protected-storage failure.
- Cover paged schedule discovery; correct schedule/enrollment identity mapping; check-in required; waiting for lecturer opening; ReadyToStart; unavailable, cancelled and checked-out states; and existing attempts that remain resumable after the new-entry cutoff.
- Cover start response loss followed by existing-attempt recovery. Assert the same attempt identity and deadline and no replacement attempt.
- Cover complete snapshot validation and unsupported question types before editing. Confirm no student response exposes correct-answer or grading information.
- Cover empty local storage with accepted server answers, stale local answers, genuinely unsent edits, wrong-account or wrong-attempt records, invalid legacy records, and migration interruption. Confirm no pending work is silently erased or replayed into a different attempt.
- Cover save response loss, retry of the same operation, numeric revision conflict, two successive edits while an earlier save is in flight, and acknowledgment of an older operation. A stale acknowledgment must not mark a newer edit saved.
- Cover submission response loss, replay of the same body operation ID and payload, final-answer acceptance or rejection, recovery of an existing receipt, and completed attempts remaining closed for editing.
- Add the deadline regression: a new save is rejected after the backend finalizes the attempt; the desktop retrieves the existing receipt without requiring a successful late save or a new submission. Preserve the unapplied answer separately.
- Cover transient connectivity errors, terminal business errors, authorization failure, and malformed responses separately. Confirm automatic retries are bounded and permanent errors do not create an endless loop.
- Keep simulated UI coverage for keyboard access, live announcements, exam selection, automatic entry, visible save state, and recovery. Its HTTP payloads must conform to the provider-verified contract.
- Existing prior art includes desktop HTTP transport tests, exam-day controller tests, autosave queue and answer-storage tests, durable submission-controller tests, player integration tests, backend attempt API tests, authentication tests, and backend architecture checks. The existing deadline-finalization backend test is especially relevant to terminal-save recovery.
- For implementation, run desktop `npm run typecheck`, `npm test -- --reporter=dot`, `npm run check:boundaries`, `node --test scripts/check-boundaries.test.mjs`, `npm run sync:check`, and `npm run build` from its project root. Type checking may write build metadata; perform it during implementation verification, not as a claim that this spec has been tested.
- For backend test-only changes, run `dotnet build LearnAble.BE.sln -c Release` and `dotnet test tests/LearnAble.Tests/LearnAble.Tests.csproj -c Release` from its project root. Use an explicitly disposable database for any database integration checks. Do not apply migrations to a real environment to verify this work.
- Add a repeatable cross-project contract check to the implementation's verification workflow. Both projects' ordinary tests passing independently is insufficient acceptance.
- Record desktop HTTP compatibility, backend behavior, and native acceptance separately. Test-host success does not replace packaged Electron, accessibility, real-device, or production signed-admission acceptance.

## Out of Scope

- Multiple-device taking/recovery workflows, concurrent-edit merging, handover, exclusive-device guarantees, and new backend device locks or leases in the first stage.
- Manual legacy-record remapping, guessed identity conversion, export tools and recovery dashboards.
- Cancelling unsupported-paper attempts, resetting their deadlines, creating replacement attempts, or adding backend paper-capability previews.

- Any backend change outside test code and test fixtures, including additive DTO/projection fields, routes, fixes to production behavior, schema/migrations, project/dependency files, and application/build/deployment configuration. A discovered backend defect is a blocker to report, not permission to fix it.

- Implementing production policy/admission signing, issuer key distribution or rotation, signed submission receipts, staff exit/resume credentials, or native restriction controls.
- Enabling protected production entry before those dependencies are available, accepting unsigned authority, or deploying the development signing fixture.
- Adding Multiple or Essay player support. This spec requires clear rejection of unsupported papers, not a new answer experience.
- Building a new proctoring-event, gesture-event, device-reporting, or WebSocket backend. Their current provisional routes must not be mistaken for supported backend contracts.
- Backend authoring, grading, bulk scheduling, administration, or unrelated web-frontend changes.
- Replacing the backend's existing architecture, changing database providers, sharing persistence entities with the desktop, or moving general HTTP access into Electron main.
- A general UI redesign, edits to upstream-synchronized UI, changes to demo emergency-recovery policy, or unrelated refactoring.
- Deleting or resetting saved work as a migration strategy.
- Production deployment, live database migration, publishing a public issue, or declaring production exam readiness.

## Further Notes

### Basis and limits

This spec synthesizes the architectural audit and the user's confirmed test seams. No separate product interview was held. It covers the alignment work across both named projects, while preserving the current single-choice scope and existing security decisions.

The initial audit found no root domain glossary or glossary map in either project. The scope interview subsequently added the desktop domain glossary to define active desktop. This spec otherwise uses existing project terms: student, exam schedule, enrollment, attendance, entry status, attempt, question snapshot, answer, revision, operation, deadline, and receipt.

The audit inspected desktop commit `91aa883` and backend commit `660daa9`. Implementers must check for contract changes since those revisions before changing code.

Earlier audit verification: three desktop transport test files passed with 14 tests; desktop import checks passed over 273 source files. Those results used local desktop fixtures and did not prove backend compatibility. Backend tests and live integration were not run during the audit. The deadline-retry failure is a static trace supported by the existing backend behavior and tests, not a newly executed end-to-end reproduction.

The backend engineering instructions reference a backend-specific skill that was absent from the inspected checkout and searched skill roots. Consult the current project instructions before backend implementation; do not claim to have followed missing references.

### Existing decisions and related work

- [Package organization plan](../../plans/001-package-organization.md): preserve the established desktop ownership and process isolation.
- [Live exam player plan](../../plans/002-assessment-player-exam-flow.md): retain existing accessible player and durable-work behavior.
- [Automatic exam-entry plan](../../plans/003-auto-enter-exam-after-lecturer-open.md): retain lecturer-controlled opening, automatic entry, and uncertain-start reconciliation.
- [ADR 0001](../../docs/adr/0001-custom-windows-restricted-exam-client.md): preserve the custom Windows restricted-client scope.
- [ADR 0002](../../docs/adr/0002-demo-recovery-takes-priority-over-lockdown.md): preserve independent emergency recovery.
- [ADR 0003](../../docs/adr/0003-separate-restrictions-from-attempt-outcomes.md): restriction release does not establish submission.
- [ADR 0004](../../docs/adr/0004-verify-signed-exam-authority-in-main.md): renderer transports documents; main verifies signed authority.
- [ADR 0005](../../docs/adr/0005-limit-native-controls-and-demo-data-retention.md): preserve existing native-control and retention limits.
- [Protected admission contract](../../PROTECTED_ADMISSION_CONTRACT.md): production signing and recovery dependencies remain explicit.

The signed-admission identity contract needs coordination with its existing workstream before protected entry can be accepted. This spec does not resolve it by declaring enrollment ID, session ID, and attempt ID interchangeable.

`ready-for-agent` means that this specification is ready for implementation planning and execution within its scope. It does not mean code has changed, tests have passed for the proposed implementation, or external admission dependencies are complete.

## Comments

- 2026-11-06 scope review completed: The user approved test-host compatibility as completion, preservation without replay of unverifiable old records, unsupported-paper detection after attempt creation without resetting time, and supported single-desktop use without a server-enforced lock. The scope contract and decision log record all seven confirmed limits. No application implementation was started.

- 2026-11-06 scope interview: The user chose the exact display label Unknown for unavailable exam details and one active desktop for the first stage, with multiple devices deferred. Completion criteria, legacy-record handling, unsupported-paper effects and device enforcement were subsequently settled in the final interview round.

- 2026-11-06 scope interview: The user restricted backend changes to tests only. Additive backend response/projection extensions are no longer allowed. Missing backend capability must be reported as a blocker. This decision approved only the backend restriction; the remaining scope decisions were confirmed later in the interview.

- 2026-11-06: Synthesized from the frontend/backend architecture audit at the user's request using the to-spec skill.
- 2026-11-06: The user confirmed the desktop HTTP adapter against backend test-host responses as the main test seam, with focused existing persistence tests for crash and retry cases.
- 2026-11-06: Published to the project's local Markdown issue tracker with Status: ready-for-agent. No implementation, public issue, commit, push, migration, or deployment was performed.

