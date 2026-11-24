# 06: Recover uncertain saves and revision conflicts

Status: ready-for-agent
Blocked by: [05: Save answers with durable operations](05-durable-answer-operations.md)
Source: [Desktop and backend contract alignment spec](../spec.md)

**What to build:** A student can recover after a lost save response or answer revision conflict. The desktop identifies accepted operations and preserves newer unsent edits.

## Acceptance criteria

- [x] Use the existing operation-status endpoint and authoritative attempt snapshot to distinguish an accepted save from an operation that remains uncertain or unapplied.
- [x] Retry an unchanged uncertain request with its original operation ID and immutable payload. Never assign a fresh ID merely because the acknowledgment was lost.
- [x] Do not send a successor revision until the predecessor's outcome and accepted revision are known. Prevent a stale response from clearing a newer pending edit.
- [x] Handle ANSWER_REVISION_CONFLICT separately from connectivity failure. Recover the server baseline, retain the student's pending selection, and avoid silent last-writer-wins overwrite.
- [x] Treat negative operation lookup together with authoritative attempt state and the backend's retry semantics; do not interpret an unavailable lookup as proof that no write occurred.
- [x] Use bounded retry/backoff behavior for transient failures and visible recovery for persistent failure. Preserve pending work during authentication failure and recovery.
- [x] Verify accepted-save response loss, repeated retries, conflict with a newer server revision, a newer local edit during reconciliation and recovery after connectivity returns.
- [x] Run the provider/consumer checks and existing persistence/controller tests for this slice. Keep terminal finalization explicit and editing blocked when the server is finalized; receipt completion after a rejected save is finished in ticket 09.

## Scope and verification

The first stage supports one active desktop for taking and recovering an attempt. Multiple-device workflows and server-enforced exclusive-device locking are outside scope. This is a supported-use limit, not a guarantee that the existing backend rejects another desktop. Do not add device leases, handover, or concurrent-edit merging.

Follow the source spec's confirmed test seams: desktop HTTP adapters against backend test-host responses, supplemented by existing persistence seams for crash and retry behavior. Each slice includes its own provider/consumer checks and user-visible or controller behavior; testing is not deferred to the final ticket.

Backend changes are limited to test code and test fixtures. Do not change backend production code, DTOs/projections, routes, business rules, authorization, persistence/schema/migrations, project/dependency files, or application/build/deployment configuration. If a required backend capability is absent, report the specific blocker. Do not change the backend or fabricate provider success.

Preserve existing desktop ownership and consume the existing backend contract. Keep production signing, signed unlock authority, new question types and unrelated backend workflows outside this ticket. Test-host verification must not introduce an unsigned production entry path.

## Comments

- 2026-11-06: The user completed the scope interview. Apply the source spec's final scope contract and its stop conditions; no backend production changes or scope expansion are authorized.

- 2026-11-06: Published using the to-tickets skill after the user approved the ten-ticket breakdown and its blocking edges. Ready-for-agent is triage readiness; implementation can start only when this ticket's blockers are complete.


### Acceptance verification — 2026-11-08

- Desktop commit: `311f9eb` on the existing `feat/windows-restricted-exam-client` branch. Backend test-only commit: `c14cbe1` on its existing `main` branch. Nothing was pushed. Pre-existing desktop `.env.example`, `.gitignore`, and `GLOSSARY.md` edits were excluded.
- Added strict operation-status decoding and identity validation. Reconciliation reads operation outcomes and an authoritative attempt snapshot. An accepted predecessor establishes the baseline; a negative lookup plus unchanged baseline permits immutable original-ID replay. An unavailable lookup never authorizes replay. Newer local edits remain pending while reconciliation and acknowledgments complete.
- Automatic recovery uses bounded backoff (500 ms, 1500 ms, 4000 ms), followed by visible manual recovery. Authentication failure preserves pending operations. Revision conflict refreshes the baseline and retains the local selection; an explicit student confirmation is required before creating a replacement against the recovered revision. Confirmation preserves unchanged uncertain operations for other questions.
- Recovery handles newer edits during snapshot reads, including a concurrent storage failure. Closed controllers ignore late responses. Finalized server state explicitly blocks editing and retains pending work; rejected-save receipt completion remains ticket 09.
- Fresh `npm run test:contract:attempt`: backend provider passed; all 86 desktop consumer checks passed using newly generated responses. Provider fixtures cover absent/accepted operations, accepted-operation lookup after a successor, conflict snapshots, and finalization.
- Full desktop suite: 618 passed across 77 files. Typecheck, package boundaries, UI sync and production/native-watchdog build passed. Existing jsdom canvas/media warnings remain. Backend Release build passed with existing analyzer warnings; full Release suite: 501 passed, 30 skipped, zero failures. Checks needing native/filesystem access ran outside the sandbox.
- Code-review skill: independent Standards and Spec reviewers reported zero findings. Backend changes are confined to one test file. InMemory test-host results do not establish PostgreSQL concurrency or production protected admission. No signing or unlock authority was changed.
- Verification logs: `recovery-contract-final.log`, `recovery-full-tests.log`, `recovery-backend-build.log`, `recovery-backend-tests.log`, and `recovery-build.log` in the parent effort directory. The ticket and logs remain under the existing `.scratch` ignore rule.
