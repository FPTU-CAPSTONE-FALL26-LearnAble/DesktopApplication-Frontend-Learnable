# 09: Recover attempts finalized at the deadline

Status: ready-for-agent
Blocked by: [08: Submit once and recover the receipt](08-durable-submission-and-receipt-recovery.md)
Source: [Desktop and backend contract alignment spec](../spec.md)

**What to build:** When the backend finalizes an exam at its deadline and rejects a late save, the desktop retrieves the existing receipt instead of repeatedly retrying that save.

## Acceptance criteria

- [x] On expiry or terminal save rejection, reconcile authoritative attempt status even when submission POST has not started.
- [x] Handle DEADLINE_REACHED and ATTEMPT_FINALIZED as terminal outcomes rather than transient save failures. Keep ANSWER_REVISION_CONFLICT on its distinct recovery path.
- [x] Recover and persist the existing authoritative receipt without requiring a successful late save, creating another attempt, or issuing an unnecessary new submission.
- [x] Keep editing disabled for a finalized attempt and retain the original server deadline. Never extend it based on restart or retry time.
- [x] Preserve unapplied late selections separately from accepted server answers. Do not report them as accepted or delete them as part of receipt recovery.
- [x] Add the regression in which a new save causes backend deadline finalization and returns a rejection while the receipt already exists. Assert receipt recovery and bounded save retries.
- [x] Also verify finalization by an earlier submission, a repeated already-accepted save after deadline, unavailable status read followed by recovery, and storage failure during receipt persistence.
- [x] Keep emergency restriction release independent of submission. Recovering an unsigned JSON receipt must not grant normal unlock authority.

## Scope and verification

The first stage supports one active desktop for taking and recovering an attempt. Multiple-device workflows and server-enforced exclusive-device locking are outside scope. This is a supported-use limit, not a guarantee that the existing backend rejects another desktop. Do not add device leases, handover, or concurrent-edit merging.

Follow the source spec's confirmed test seams: desktop HTTP adapters against backend test-host responses, supplemented by existing persistence seams for crash and retry behavior. Each slice includes its own provider/consumer checks and user-visible or controller behavior; testing is not deferred to the final ticket.

Backend changes are limited to test code and test fixtures. Do not change backend production code, DTOs/projections, routes, business rules, authorization, persistence/schema/migrations, project/dependency files, or application/build/deployment configuration. If a required backend capability is absent, report the specific blocker. Do not change the backend or fabricate provider success.

Preserve existing desktop ownership and consume the existing backend contract. Keep production signing, signed unlock authority, new question types and unrelated backend workflows outside this ticket. Test-host verification must not introduce an unsigned production entry path.

## Comments

- 2026-11-06: The user completed the scope interview. Apply the source spec's final scope contract and its stop conditions; no backend production changes or scope expansion are authorized.

- 2026-11-06: Published using the to-tickets skill after the user approved the ten-ticket breakdown and its blocking edges. Ready-for-agent is triage readiness; implementation can start only when this ticket's blockers are complete.


- 2026-11-08: Implemented and reviewed after the user confirmed ticket 08 complete. Desktop commit a83d864; backend test-only commit 2d017f9. Expiry and terminal saves recover and persist the existing receipt without a new submit; unapplied selections and storage retry remain available independently. Standards and spec review: no remaining findings.
- 2026-11-08 verification: desktop typecheck, full suite (80 files / 687 tests), attempt provider/consumer gate (155 consumer tests), boundary check, boundary script tests (9), UI sync check and production build passed. Backend Release solution build passed with analyzer warnings; full Release suite passed (501 passed / 30 skipped), followed by the strengthened Release provider fixture test. Test-host HTTP compatibility is verified; packaged native acceptance and production signed admission remain separate dependencies.
