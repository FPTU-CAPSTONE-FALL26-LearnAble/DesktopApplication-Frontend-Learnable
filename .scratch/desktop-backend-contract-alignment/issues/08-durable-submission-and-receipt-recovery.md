# 08: Submit once and recover the receipt

Status: ready-for-agent
Blocked by: [06: Recover uncertain saves and revision conflicts](06-uncertain-save-and-conflict-recovery.md)
Source: [Desktop and backend contract alignment spec](../spec.md)

**What to build:** A student submits the same durable request across retries and receives the backend's authoritative receipt, including when the original response is lost.

## Acceptance criteria

- [x] Record the submission operation ID and immutable request payload durably before POST /exam-attempts/{attemptId}/submit. Send the operation ID in the body; a header-only key is insufficient.
- [x] Include final-answer operations in the backend-supported shape when required. Preserve their identities and revision preconditions and process each final-answer outcome.
- [x] On an ambiguous response, reconcile operation/attempt status before retrying. Replay the same recorded body and operation ID; do not create a new submission intent.
- [x] Validate and retain the authoritative receipt, attempt identity, status and final-answer outcomes. Never represent unapplied or rejected final answers as accepted.
- [x] Persist completed submission state safely. If local receipt persistence fails after server acceptance, retain the locked recovery state and recover the same receipt on retry.
- [x] Submitted attempts remain closed for editing. The original deadline and identity are preserved across retries.
- [x] An ordinary backend JSON receipt confirms attempt outcome only; it must not authorize Electron main to release restrictions or weaken signed-receipt requirements.
- [x] Verify successful submission, final-answer outcomes, lost response, same-request replay, already-submitted recovery, malformed receipt and local persistence failure using provider cases and existing submission/player tests.
- [x] This ticket can proceed after 06 independently of legacy migration in 07; use current-format durable records and do not replace or delete legacy data.

## Scope and verification

The first stage supports one active desktop for taking and recovering an attempt. Multiple-device workflows and server-enforced exclusive-device locking are outside scope. This is a supported-use limit, not a guarantee that the existing backend rejects another desktop. Do not add device leases, handover, or concurrent-edit merging.

Follow the source spec's confirmed test seams: desktop HTTP adapters against backend test-host responses, supplemented by existing persistence seams for crash and retry behavior. Each slice includes its own provider/consumer checks and user-visible or controller behavior; testing is not deferred to the final ticket.

Backend changes are limited to test code and test fixtures. Do not change backend production code, DTOs/projections, routes, business rules, authorization, persistence/schema/migrations, project/dependency files, or application/build/deployment configuration. If a required backend capability is absent, report the specific blocker. Do not change the backend or fabricate provider success.

Preserve existing desktop ownership and consume the existing backend contract. Keep production signing, signed unlock authority, new question types and unrelated backend workflows outside this ticket. Test-host verification must not introduce an unsigned production entry path.

## Comments

- 2026-11-06: The user completed the scope interview. Apply the source spec's final scope contract and its stop conditions; no backend production changes or scope expansion are authorized.

- 2026-11-06: Published using the to-tickets skill after the user approved the ten-ticket breakdown and its blocking edges. Ready-for-agent is triage readiness; implementation can start only when this ticket's blockers are complete.

### Acceptance verification — 2026-11-08

- Desktop commit: `eeda97c` on `feat/windows-restricted-exam-client`. Backend test-only commit: `c2a7bda` on `main`. Nothing was pushed. Pre-existing desktop `.env.example`, `.gitignore`, and `GLOSSARY.md` changes were excluded.
- Added candidate/attempt-scoped current-format submission storage. The immutable body, submission operation ID, final-answer operation identities and revision preconditions are durable before POST. Existing legacy and answer records are retained.
- Backend player now offers submission confirmation, synchronous editing lock, visible recovery and authoritative receipt/outcome display by question. Final-answer outcomes distinguish accepted/already-accepted/unapplied selections. Ordinary receipts never call native release or replace signed authority.
- Lost responses and restart recovery query submission operation status and the authoritative attempt before replaying the exact durable body. Replay results must match any reconciled receipt. Unavailable lookups prohibit replay; transient retries are bounded. Completed response persistence failures retain the lock and original journal for receipt recovery.
- Explicit answer recovery can finish an uncertain predecessor and a newer revision while editing stays locked. Initial storage-read recovery does not implicitly initiate submission. Malformed or contradictory receipts cannot publish completion.
- Fresh `npm run test:contract:attempt`: backend provider passed and all 137 desktop consumer checks passed against newly produced responses. Provider cases cover accepted/already-accepted/unapplied finals, immutable replay, operation lookup and existing receipts.
- Full desktop suite: 669 passed across 80 files. `npm run typecheck`, `npm run check:boundaries`, `node --test scripts/check-boundaries.test.mjs` (9 passed), `npm run sync:check`, and `npm run build` all passed. Existing jsdom canvas/media warnings remain.
- Backend Release build passed with existing analyzer warnings. Full Release test suite: 501 passed, 30 skipped, zero failures. Backend changes are confined to `tests/LearnAble.Tests/DesktopAttemptContractTests.cs`; no production backend code or configuration changed.
- Code-review skill: independent Standards and Spec reviews found one maintainability concern and two recovery defects, all fixed. Both final re-reviews reported zero outstanding findings. Regressions were observed failing before the recovery fixes and passing afterward.
- Limits: InMemory test-host compatibility does not establish PostgreSQL concurrency, packaged Electron/NVDA acceptance, or production protected entry/signing. Automatic receipt completion after a rejected terminal save remains ticket 09.
- Verification logs in the parent effort directory: `submission-contract-final.log`, `submission-full-tests-final.log`, `submission-backend-build-final.log`, `submission-backend-tests-final.log`, and `submission-build-final.log`. Ticket and logs remain under the existing `.scratch` ignore rule.

