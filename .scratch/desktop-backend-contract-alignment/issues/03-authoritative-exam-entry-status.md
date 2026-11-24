# 03: Follow server check-in and opening decisions

Status: ready-for-agent
Blocked by: [02: Show the student's exam schedules](02-student-exam-schedules.md)
Source: [Desktop and backend contract alignment spec](../spec.md)

**What to build:** The selected exam shows the student's real attendance and entry state. The student waits for server-authorized opening, while local device readiness remains a separate prerequisite.

## Acceptance criteria

- [x] Read /me/exam-schedules/{scheduleId}/entry-status with the selected schedule identity. Translate the actual entry, attendance and attempt states instead of forcing them into one provisional status enum.
- [x] Show and test not-checked-in, waiting-for-open, ReadyToStart, in-progress, submitted, checked-out and unavailable states. Retain stable server message codes for decisions.
- [x] Use the authoritative status read for polling and catch-up. Do not require the provisional enrollment WebSocket route or infer check-in/opening from elapsed mock time.
- [x] Keep device readiness local until an authenticated reporting contract exists. Remove reliance on an absent remote device-check endpoint without manufacturing a successful remote report.
- [x] Local device success must not grant server entry permission. A scheduled start time must not imply that the lecturer has opened the exam.
- [x] Provide cancellation/disposal behavior so a stale status response for a previous selection cannot change the current exam's state.
- [x] Verify the complete status-to-screen behavior with backend-produced cases and existing exam-day controller/UI tests, including unavailable or cancelled schedules and authentication failure.
- [x] Preserve protected-admission checks and independent demo recovery. This slice does not add an unsigned production start path.

## Scope and verification

### Acceptance verification — 2026-11-06

- Desktop implementation: `ceee877`; backend test-only provider: `ebfff11`. Both were committed to their existing branches; nothing was pushed.
- The adapter validates `/me/exam-schedules/{scheduleId}/entry-status`, checks response identity, retains separate attendance/entry/schedule states and attempt identity, preserves message codes, and synchronizes server time only for live reads.
- Controller and guarded-screen tests consume backend-produced not-checked-in, waiting, ready, in-progress, submitted, checked-out, cancelled/closed/draft and authentication-failure cases. Server announcements remain visible and accessible.
- Serial polling replaces the provisional enrollment WebSocket for schedule selections. Cancellation and generation checks cover sign-out, disposal and switching to another schedule while an old response is pending. A red-then-green regression verifies retry catch-up across a polling deadline.
- Device results remain local and cannot grant permission or manufacture remote reporting success. Schedule entry cannot fall back to legacy unsigned start. Signed admission and independent demo recovery remain unchanged; ordinary attempt start/recovery remains ticket 04.
- Fresh `npm run test:contract:entry`: provider passed and 22 desktop consumer tests passed. Final `npm test -- --reporter=dot`: 531 passed in 70 files. Typecheck, package boundaries, nine boundary-script tests, UI sync and production build passed. Initial sandbox-only secure-storage failures passed on the authorized full-suite rerun.
- Backend Release build passed with existing analyzer warnings; full Release tests: 443 passed, 21 skipped, zero failures. The disposable InMemory host does not establish PostgreSQL behavior, native acceptance or protected production entry.
- Separate Standards and Spec reviews have no unresolved findings after fixing the polling/retry race and extracting the shared entry-permission predicate. Logs are local under the parent effort directory (`entry-*.log`).
- Pre-existing environment-file, ignore-file and glossary changes were excluded from commits. This local ticket remains outside version control under the repository's existing `.scratch` ignore rule.

The first stage supports one active desktop for taking and recovering an attempt. Multiple-device workflows and server-enforced exclusive-device locking are outside scope. This is a supported-use limit, not a guarantee that the existing backend rejects another desktop. Do not add device leases, handover, or concurrent-edit merging.

Follow the source spec's confirmed test seams: desktop HTTP adapters against backend test-host responses, supplemented by existing persistence seams for crash and retry behavior. Each slice includes its own provider/consumer checks and user-visible or controller behavior; testing is not deferred to the final ticket.

Backend changes are limited to test code and test fixtures. Do not change backend production code, DTOs/projections, routes, business rules, authorization, persistence/schema/migrations, project/dependency files, or application/build/deployment configuration. If a required backend capability is absent, report the specific blocker. Do not change the backend or fabricate provider success.

Preserve existing desktop ownership and consume the existing backend contract. Keep production signing, signed unlock authority, new question types and unrelated backend workflows outside this ticket. Test-host verification must not introduce an unsigned production entry path.

## Comments

- 2026-11-06: The user completed the scope interview. Apply the source spec's final scope contract and its stop conditions; no backend production changes or scope expansion are authorized.

- 2026-11-06: Published using the to-tickets skill after the user approved the ten-ticket breakdown and its blocking edges. Ready-for-agent is triage readiness; implementation can start only when this ticket's blockers are complete.


