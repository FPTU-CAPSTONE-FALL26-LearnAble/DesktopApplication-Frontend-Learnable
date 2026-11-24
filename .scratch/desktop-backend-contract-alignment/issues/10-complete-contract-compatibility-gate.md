# 10: Verify the complete supported flow

Status: ready-for-agent
Blocked by: [07: Restore work after restart and migrate old records](07-restart-and-legacy-answer-recovery.md); [09: Recover attempts finalized at the deadline](09-deadline-finalization-recovery.md)
Source: [Desktop and backend contract alignment spec](../spec.md)

**What to build:** Maintainers can run one repeatable compatibility workflow covering the supported student flow. The simulated backend uses the verified wire contract, and the complete flow is checked from sign-in through recovery and submission.

## Acceptance criteria

- [x] Measure completion through the confirmed backend test-host/provider-consumer and UI/controller/persistence checks. Do not require or claim protected production entry, deployment or production readiness for this milestone.

- [x] Combine the provider/consumer cases introduced in each earlier ticket into a documented repeatable cross-project compatibility command/workflow. Check current backend serialization, routes, statuses and errors rather than trusting stale exported fixtures.
- [x] The workflow covers login and current user, paged schedules, authoritative entry status, attempt start/read, accepted and uncertain saves, conflict recovery, restart/legacy recovery, submission and deadline finalization.
- [x] Update the desktop's simulated responses and UI scenario handlers to conform to the same verified wire contract. Remove reliance on the provisional enrollment/session protocol for the supported flow.
- [x] Preserve useful UI scenarios for keyboard access, live announcements, exam selection, automatic entry, visible save state and recovery. Simulated transport must not claim to implement absent device, WebSocket, proctoring or gesture contracts.
- [x] Demonstrate that a deliberate incompatible provider response or route change fails the compatibility check until the consumer and simulated responses are aligned.
- [x] Run the source spec's required desktop and backend verification commands and record actual results and limitations. Use disposable resources only; do not apply live migrations or deploy.
- [x] Confirm no regressions to process/package ownership, secure token storage, student role/ownership enforcement, saved-work isolation or upstream UI synchronization.
- [x] Record ordinary HTTP compatibility separately from protected native and production admission acceptance. Do not introduce a production bypass or claim that these checks satisfy signing, key-distribution or native-control dependencies.
- [x] Keep all ticket 07 migration and ticket 09 terminal-recovery scenarios green in the final supported-flow verification.

## Scope and verification

The first stage supports one active desktop for taking and recovering an attempt. Multiple-device workflows and server-enforced exclusive-device locking are outside scope. This is a supported-use limit, not a guarantee that the existing backend rejects another desktop. Do not add device leases, handover, or concurrent-edit merging.

Follow the source spec's confirmed test seams: desktop HTTP adapters against backend test-host responses, supplemented by existing persistence seams for crash and retry behavior. Each slice includes its own provider/consumer checks and user-visible or controller behavior; testing is not deferred to the final ticket.

Backend changes are limited to test code and test fixtures. Do not change backend production code, DTOs/projections, routes, business rules, authorization, persistence/schema/migrations, project/dependency files, or application/build/deployment configuration. If a required backend capability is absent, report the specific blocker. Do not change the backend or fabricate provider success.

Preserve existing desktop ownership and consume the existing backend contract. Keep production signing, signed unlock authority, new question types and unrelated backend workflows outside this ticket. Test-host verification must not introduce an unsigned production entry path.

## Comments

- 2026-11-06: The user completed the scope interview. Apply the source spec's final scope contract and its stop conditions; no backend production changes or scope expansion are authorized.

- 2026-11-06: Published using the to-tickets skill after the user approved the ten-ticket breakdown and its blocking edges. Ready-for-agent is triage readiness; implementation can start only when this ticket's blockers are complete.



### Acceptance verification — 2026-11-08

- Implemented the repeatable `npm run test:contract` workflow, documented in root `BACKEND_COMPATIBILITY.md`. It runs all four current backend Release provider tests, requires every fresh export, runs all agreed HTTP/controller/persistence/recovery checks, and rejects deliberate incompatible response and route changes in both consumers and simulated-wire comparisons. No cached fallback or backend production changes.
- MSW scenarios now use authenticated schedule/entry-status/attempt/save/operation-status/submit contracts. Removed provisional enrollment/session, remote device, gesture, proctoring and WebSocket success handlers. Ten English Single questions, explicit lecturer opening, selection, automatic entry, keyboard and announcement coverage remain. Late new entry respects cutoff; existing attempts retain their original deadline across recovery. Simulator receipt digests are explicitly synthetic and cannot grant signed/native authority.
- Fresh provider parity found a real additional schedule field (`invigilationSlotId`); simulator aligned and offline schedule fixture regenerated through the unchanged provider test. No backend code or tests changed (backend HEAD `2d017f9`).
- Final desktop full suite: 81 files / 690 tests passed. Final cross-project gate: 4 provider tests, 28 consumer/UI/persistence files / 295 tests passed, and both negative drift probes succeeded. All ticket 07 legacy/restart and ticket 09 terminal-recovery scenarios included. Typecheck, package boundaries (304 source files), boundary script tests (9), UI sync and production/native-watchdog build passed.
- Backend required Release solution build passed; required Release full test suite: 501 passed / 30 PostgreSQL-dependent tests skipped. Disposable InMemory HTTP-host checks do not prove PostgreSQL behavior. No live migration or deployment. Initial sandbox provider execution failed; rerun outside sandbox passed. Existing jsdom canvas/media warnings remain.
- Code-review skill: independent Standards and Spec reviews completed. Standards: 0 findings. Spec: early-terminal countdown mismatch reproduced and fixed; follow-up 0 remaining findings. Production admission, pinned signed authority, main/preload ownership, secure token storage, backend student role/ownership rules, saved-work isolation, and upstream synchronized UI remain intact. HTTP compatibility does not establish packaged/native/NVDA acceptance, production signing/key distribution or exclusive-device enforcement.
- Actual run logs: `gate-contract.log`, `gate-desktop-tests.log`, `gate-backend-build.log`, `gate-backend-tests.log`, and `gate-build.log` in the parent effort directory. They and this local ticket remain ignored under `.scratch`. Pre-existing `.env.example`, `.gitignore`, and `GLOSSARY.md` edits are excluded from the commit.

- Committed as 7f44ca7 (Complete desktop backend compatibility gate) on feat/windows-restricted-exam-client. Nothing pushed; only the pre-existing .env.example deletion, .gitignore changes and untracked GLOSSARY.md remain outside the commit.
