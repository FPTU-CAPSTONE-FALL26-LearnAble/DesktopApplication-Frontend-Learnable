# 04: Start or recover the correct attempt

Status: ready-for-agent
Blocked by: [03: Follow server check-in and opening decisions](03-authoritative-exam-entry-status.md)
Source: [Desktop and backend contract alignment spec](../spec.md)

**What to build:** When entry is permitted, the selected schedule starts its one attempt, or recovers that same attempt after an uncertain response. The desktop loads the authoritative question snapshot and deadline.

## Acceptance criteria

- [x] Use POST /me/exam-schedules/{scheduleId}/attempt for ordinary start and GET on the same route to locate the existing attempt. Handle both newly created and existing-attempt responses.
- [x] Preserve automatic entry after the existing prerequisites succeed. Do not introduce a normal Start button or bypass protected admission to exercise this contract in production.
- [x] After a lost or ambiguous start response, reconcile the same schedule before another creation request. Assert one attempt identity and an unchanged deadline.
- [x] Respect the backend's existing-attempt entry decision after the new-entry cutoff. Do not apply the new-entry cutoff locally to an otherwise resumable attempt.
- [x] Load /exam-attempts/{attemptId} as the complete snapshot, retaining questions, option identities, saved answers, revisions, last operation IDs, status, deadline, server time and receipt. Do not call an absent separate questions endpoint.
- [x] Validate the whole paper before enabling editing. Unsupported Multiple or Essay questions produce a clear unsupported-paper state; no question is silently discarded or converted to Single.
- [x] Accept that question types are discovered after attempt creation and the deadline may already be running. Preserve the attempt and its original deadline. Do not cancel, reset time, create a replacement attempt or add a backend preview endpoint. Verify this blocked-editing outcome.
- [x] Map attempt-question IDs without substituting authoring IDs or displayed question positions. Student-visible responses must not expose correct-answer or grading information.
- [x] Verify new start, existing start, lost response, resumed attempt, finalized attempt and invalid/unsupported snapshot through provider cases and desktop controller/player seams.
- [x] Until ticket 05 connects compatible persistence, keep real-backend editing unavailable rather than falling through to provisional saves. This slice is independently verifiable as start/recovery and validated snapshot loading.

## Scope and verification

The first stage supports one active desktop for taking and recovering an attempt. Multiple-device workflows and server-enforced exclusive-device locking are outside scope. This is a supported-use limit, not a guarantee that the existing backend rejects another desktop. Do not add device leases, handover, or concurrent-edit merging.

Follow the source spec's confirmed test seams: desktop HTTP adapters against backend test-host responses, supplemented by existing persistence seams for crash and retry behavior. Each slice includes its own provider/consumer checks and user-visible or controller behavior; testing is not deferred to the final ticket.

Backend changes are limited to test code and test fixtures. Do not change backend production code, DTOs/projections, routes, business rules, authorization, persistence/schema/migrations, project/dependency files, or application/build/deployment configuration. If a required backend capability is absent, report the specific blocker. Do not change the backend or fabricate provider success.

Preserve existing desktop ownership and consume the existing backend contract. Keep production signing, signed unlock authority, new question types and unrelated backend workflows outside this ticket. Test-host verification must not introduce an unsigned production entry path.

## Comments

- 2026-11-06: The user completed the scope interview. Apply the source spec's final scope contract and its stop conditions; no backend production changes or scope expansion are authorized.

- 2026-11-06: Published using the to-tickets skill after the user approved the ten-ticket breakdown and its blocking edges. Ready-for-agent is triage readiness; implementation can start only when this ticket's blockers are complete.


### Acceptance verification — 2026-11-08

- Desktop commits: `e26073d`, `d7d114d`, `f720b7a`; backend test-only provider commit: `dba6da4` (externally rebased from `ed467af`). Committed on the existing branches; nothing was pushed.
- Ordinary start handles backend-created and existing attempts. Ambiguous POST outcomes reconcile the same schedule by GET before any later creation. Authoritative attempt reads preserve question/option identities, complete saved-answer revision and operation metadata, status, server time, deadline and receipt.
- Whole-paper decoding rejects invalid snapshots and grading/correct-answer data. Multiple and Essay papers remain intact in memory and display a blocked-editing state. Single papers use the existing player with editing disabled; provisional persistence/submission is never mounted for backend attempts.
- Production still requires signed admission. Recovery binds to the explicit signed attempt ID and deadline, distinct from its signed session ID. Main-verified Active/Suspended admission can be reused after a failed snapshot read without arming the desktop again. Account/schedule/lockdown checks prevent unrelated admission reuse.
- Fresh `npm run test:contract:attempt`: provider passed and 39 desktop consumer tests passed, including the actual runtime recovery seam. Typecheck, package boundaries, nine boundary-script tests, UI sync, and production build passed.
- Backend Release build passed with existing analyzer warnings. Full Release suite on the current externally rebased backend: 501 passed, 30 skipped, zero failures. The Release build and fresh 39-case consumer gate were repeated successfully after that rebase. Provider test host uses disposable InMemory state; this does not establish PostgreSQL behavior, native acceptance, or production signing readiness.
- Standards review: no findings. Spec review found the already-admitted snapshot retry gap; its red/green regression and fix were re-reviewed with no remaining findings.
- Local logs are under the parent effort directory (`attempt-*.log`). Pre-existing environment-file, ignore-file and glossary changes were excluded from commits. This ticket stays outside version control under the existing `.scratch` ignore rule.
- Final desktop suite: 571 passed across 74 files using one-to-two workers. Initial sandbox-only encrypted-storage failures cleared outside the sandbox; a parallel-load demo-player timeout passed in isolation and in the reduced-worker full rerun.
