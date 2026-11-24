# 02: Show the student's exam schedules

Status: ready-for-agent
Blocked by: [01: Sign in with the real backend](01-real-backend-sign-in.md)
Source: [Desktop and backend contract alignment spec](../spec.md)

**What to build:** After signing in, a student sees the authorized exam schedules and can select the intended exam using real backend data.

## Acceptance criteria

- [x] Load schedules from /me/exam-schedules using the actual paged response contract. Handle multiple pages so that an authorized schedule is not silently omitted.
- [x] Retain schedule, enrollment and attempt identities as distinct concepts. Do not substitute an enrollment ID for the schedule ID required by subsequent requests.
- [x] Map server timestamps without dropping offsets. Use the supported explicit time-range query for the existing date-selection behavior; do not invent an institution timezone or infer lecturer opening from scheduled time.
- [x] Display authorized server metadata for the exam, room and seat where available. Keep detail labels visible and display the exact text Unknown for missing values; do not fabricate subject details, duration or seat values to satisfy provisional schemas. Replace Unknown only when an existing authorized server response provides the real value.
- [x] Show meaningful empty, loading and retryable error states. Selection must refer to the same schedule after pagination and refetch.
- [x] Add backend-produced cases and desktop HTTP/UI assertions for empty schedules, multiple pages, offset-bearing times, missing optional metadata, authentication failure and correct selection identity. Assert that absent details remain labeled Unknown and that a later authorized value replaces that label.
- [x] Use existing backend mappings and projections unchanged. Do not add response fields or expose persistence entities. If required display data is absent, display Unknown; do not infer exam duration from shift length.

## Acceptance verification — 2026-11-06

All seven acceptance criteria are complete for the agreed schedule-discovery and selection seams. Implementation commits: desktop `8fad44b`, backend tests `f0832f6`.

| Criterion | Implementation and verification evidence |
| --- | --- |
| 1. Complete paged discovery | [HTTP adapter](../../../src/renderer/api/testDay.ts) decodes the backend envelope, loads every page, and rejects incomplete/inconsistent results. [Provider consumer tests](../../../src/renderer/api/schedules.test.ts) verify 21 schedules across two pages and retry from page one after a later-page failure. |
| 2. Distinct identities | [Domain types](../../../src/shared/domain/enrollment.ts) retain `scheduleId` separately from the unavailable enrollment identity. [Controller/UI tests](../../../src/renderer/features/exam-day/routes/Schedules.integration.test.tsx) verify selection uses the schedule ID, leaves enrollment identity null, and never calls a legacy enrollment route with that ID. Discovery does not fabricate an attempt identity. |
| 3. Timestamp and query semantics | [Wire schema](../../../src/shared/contracts/schedules.ts) accepts explicit timestamp offsets; the adapter preserves their original strings and sends explicit local-calendar day bounds. Consumer tests assert the provider's `+07:00` timestamp and query instants. Discovery grants no entry permission. |
| 4. Authorized metadata and Unknown | [Confirmation screen](../../../src/renderer/features/exam-day/routes/ConfirmExamRoute.tsx) keeps subject, duration, room and seat labels visible. Provider-backed UI tests assert missing details display `Unknown` and an authorized seat assignment replaces that label after refetch. Duration remains null rather than being inferred from the shift. |
| 5. Loading, empty, retry and stable selection | Controller/UI tests exercise loading, empty schedules, a retryable later-page failure and refresh. Both explicit selection and the default choice arriving after loading retain the same schedule through reordered results. |
| 6. Provider/consumer coverage | [Backend test-host exporter](../../../../Backend-LearnAble/tests/LearnAble.Tests/DesktopScheduleContractTests.cs) produces empty, paged, offset-bearing, missing-seat, assigned-seat and authentication-failure cases through the existing HTTP pipeline. `npm run test:contract:schedules` consumes a fresh export in desktop HTTP/UI tests, failing if the provider cannot produce it. |
| 7. Unchanged backend production contract | Backend commit `f0832f6` changes only the provider test. Existing response mappings and projections remain unchanged; desktop missing-value handling supplies no new response fields or fabricated duration. |

### Recorded verification

The following checks were executed during implementation. This acceptance-record update does not rerun tests or expand the ticket's scope.

- Discovery uses the real paged /me/exam-schedules envelope, explicit local-calendar day bounds, and offset-preserving timestamps. It rejects incomplete/inconsistent pages rather than publishing a partial list.
- Schedule selections retain scheduleId; discovery leaves enrollmentId and duration null and does not invent an attempt identity. The real runtime uses listTodaySchedules. Missing details stay labeled Unknown, and an authorized seat assignment replaces Unknown on refresh.
- Default and explicit selections remain attached to the same schedule across reordered refreshes. Loading, empty, retryable failure and rejected authentication have HTTP/UI/controller coverage.
- Backend provider commit f0832f6 adds only DesktopScheduleContractTests.cs. It exports actual production-pipeline responses through the existing disposable InMemory test host; no backend production, dependency or configuration files changed.
- npm run test:contract:schedules: provider passed; 10 desktop HTTP/UI consumer tests passed against a fresh temporary export. npm run test:contract:auth: provider passed; 26 desktop consumers passed through the shared runner.
- Final npm test: 509 passed across 67 files. npm run typecheck, npm run check:boundaries, npm run sync:check and npm run build passed.
- Backend dotnet build LearnAble.BE.sln --no-restore passed with existing analyzer warnings. Full backend dotnet test --no-build --no-restore: 442 passed, 21 skipped, zero failed. Skipped checks are not claimed as verified.
- Code review: Standards has no unresolved findings. Spec's default-selection refresh finding was reproduced in a failing regression, fixed, and re-reviewed with no unresolved findings.
- Ticket 03 still owns authoritative entry status, attendance and eligibility. Until that adapter is connected, confirmation preserves the selected schedule and displays an explicit entry-unavailable state; it never sends the schedule ID to a provisional enrollment route. Production protected entry remains subject to its existing signing dependencies.
- Desktop verification logs are under ../verification/02/. These checks establish the agreed test-host seams, not live deployment or PostgreSQL behavior. Unrelated local changes were excluded, and nothing was pushed.

## Scope and verification

The first stage supports one active desktop for taking and recovering an attempt. Multiple-device workflows and server-enforced exclusive-device locking are outside scope. This is a supported-use limit, not a guarantee that the existing backend rejects another desktop. Do not add device leases, handover, or concurrent-edit merging.

Follow the source spec's confirmed test seams: desktop HTTP adapters against backend test-host responses, supplemented by existing persistence seams for crash and retry behavior. Each slice includes its own provider/consumer checks and user-visible or controller behavior; testing is not deferred to the final ticket.

Backend changes are limited to test code and test fixtures. Do not change backend production code, DTOs/projections, routes, business rules, authorization, persistence/schema/migrations, project/dependency files, or application/build/deployment configuration. If a required backend capability is absent, report the specific blocker. Do not change the backend or fabricate provider success.

Preserve existing desktop ownership and consume the existing backend contract. Keep production signing, signed unlock authority, new question types and unrelated backend workflows outside this ticket. Test-host verification must not introduce an unsigned production entry path.

## Comments

- 2026-11-06: The user completed the scope interview. Apply the source spec's final scope contract and its stop conditions; no backend production changes or scope expansion are authorized.

- 2026-11-06: Published using the to-tickets skill after the user approved the ten-ticket breakdown and its blocking edges. Ready-for-agent is triage readiness; implementation can start only when this ticket's blockers are complete.

- 2026-11-06 acceptance update: Confirmed all seven criteria are checked and added per-criterion evidence for desktop `8fad44b` and backend test commit `f0832f6`. Entry status remains ticket 03; triage status and scope are unchanged.

