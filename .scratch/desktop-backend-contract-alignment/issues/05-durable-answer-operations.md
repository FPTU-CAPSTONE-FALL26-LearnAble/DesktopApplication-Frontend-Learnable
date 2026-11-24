# 05: Save answers with durable operations

Status: ready-for-agent
Blocked by: [04: Start or recover the correct attempt](04-start-and-recover-attempt.md)
Source: [Desktop and backend contract alignment spec](../spec.md)

**What to build:** A student can select a supported single-choice answer and save it through the real backend. The app preserves the pending operation locally and shows saved only after a matching server acknowledgment.

## Acceptance criteria

- [x] Place answer-selection, accepted server state and pending operations behind the attempt module. Views must not construct operation IDs, revision preconditions or HTTP payloads.
- [x] Establish the accepted numeric revision baseline from the server snapshot. Keep local edit identity separate from backend revision numbers.
- [x] Persist an immutable operation ID, attempt/question association, answer payload, base revision and successor revision before sending the operation to PUT /exam-attempts/{attemptId}/answers/{attemptQuestionId}.
- [x] A persistence failure prevents an unsafe send and produces a visible recoverable storage error. Existing answer data remains intact.
- [x] Process the backend acknowledgment and mark only the matching operation/revision accepted. An acknowledgment for an older edit must leave a newer edit pending.
- [x] Serialize successor operations against the accepted revision. Do not assume that incrementing a local UUID or using a client timestamp satisfies backend concurrency rules.
- [x] Restore accepted server selections for a current-format attempt before editing. Keep records isolated by authenticated account and attempt; do not merge unrelated records.
- [x] Verify successful save, storage failure, malformed acknowledgment, two edits with one in flight, and stale acknowledgment using backend-produced save cases plus focused existing storage tests.
- [x] Keep uncertain operations durably pending when a response is lost. Do not silently mark them saved or generate replacement operations; full outcome reconciliation is delivered by ticket 06.
- [x] If legacy or conflicting records cannot yet be reconciled safely, retain them and show a clear recovery-required state; do not reset them to make this slice pass.

## Scope and verification

The first stage supports one active desktop for taking and recovering an attempt. Multiple-device workflows and server-enforced exclusive-device locking are outside scope. This is a supported-use limit, not a guarantee that the existing backend rejects another desktop. Do not add device leases, handover, or concurrent-edit merging.

Follow the source spec's confirmed test seams: desktop HTTP adapters against backend test-host responses, supplemented by existing persistence seams for crash and retry behavior. Each slice includes its own provider/consumer checks and user-visible or controller behavior; testing is not deferred to the final ticket.

Backend changes are limited to test code and test fixtures. Do not change backend production code, DTOs/projections, routes, business rules, authorization, persistence/schema/migrations, project/dependency files, or application/build/deployment configuration. If a required backend capability is absent, report the specific blocker. Do not change the backend or fabricate provider success.

Preserve existing desktop ownership and consume the existing backend contract. Keep production signing, signed unlock authority, new question types and unrelated backend workflows outside this ticket. Test-host verification must not introduce an unsigned production entry path.

## Comments

- 2026-11-06: The user completed the scope interview. Apply the source spec's final scope contract and its stop conditions; no backend production changes or scope expansion are authorized.

- 2026-11-06: Published using the to-tickets skill after the user approved the ten-ticket breakdown and its blocking edges. Ready-for-agent is triage readiness; implementation can start only when this ticket's blockers are complete.

### Acceptance verification — 2026-11-08

- Desktop commits: `9efb9d2`, `b15dfd7` on the existing `feat/windows-restricted-exam-client` branch. Backend test-only commit: `bc80831` on its existing `main` branch. Nothing was pushed. Pre-existing environment-file, ignore-file and glossary edits were excluded.
- The attempt module owns accepted server baselines, local edit identity, immutable revisioned operations, persistence-before-send, matching acknowledgment acceptance, and serialized successors. The supported Single player restores server selections and uses this module for editing; provisional submission remains disconnected.
- Current-format records use an atomic account/attempt-scoped `learnable.exam.answers.v1:` local-storage record. Existing IndexedDB answer rows are inspected without conversion or deletion. Unverifiable, legacy, conflicting, malformed-response and uncertain-operation states retain their work and block editing for recovery. Ticket 06 owns outcome reconciliation and replay.
- Recoverable storage errors prevent unsafe sends and retain existing bytes. Focused tests cover storage retry before send and after acknowledgment, newer edits racing older acknowledgments and storage failures, lost responses, stale acknowledgments, account/attempt isolation, legacy retention, parent rerenders, suspension and the original deadline.
- Final fresh `npm run test:contract:attempt`: backend provider passed and all 69 consumer tests passed using newly generated host responses. The gate includes save adapters, answer controller, persistence, attempt entry/runtime, and player behavior. An older unsupported-type assertion was corrected to tolerate provider question ordering.
- Final desktop suite: 601 tests passed across 77 files with one-to-two workers. Typecheck, package boundaries, all nine boundary-script tests, UI sync, and production build passed. Tests requiring filesystem/native access ran outside the sandbox.
- Backend Release build passed with existing analyzer warnings; full Release suite: 501 passed, 30 skipped, zero failures. Backend production code, project/dependency/configuration files and schema were not changed. Test-host InMemory behavior does not establish PostgreSQL concurrency or production protected admission.
- Code-review skill: Standards and Spec reviewed independently. One low-priority duplicate-construction suggestion was addressed and re-reviewed; both axes finished with no remaining findings. Final logs are `answers-*.log` in the parent effort directory. This ticket remains under the existing `.scratch` ignore rule.

