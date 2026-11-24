# Signed session status and service-disconnection contract

Covers ticket 12. The desktop never accepts the browser's online flag, a cached document or a renderer assertion as proof that the exam service is reachable.

## Behavior

- Main measures the **30 second reconnection window** from the last *verified* service contact (admission or signed status), using its own timer. Answering stays available through the window when otherwise permitted. At the threshold main suspends with reason `service-disconnected` (kind connectivity). Work and the original deadline are untouched.
- The renderer polls signed status (every 10 s, every 3 s while degraded). A failed request is reported with `reportObservation("service-unreachable")` (`lockdown:report-observation`). It only changes `connectivity` to `interrupted` for display. It cannot suspend early, cannot clear anything and no "reachable" observation exists.
- `LockdownState.statusChallenge` is a main-generated, one-use 32-byte hex challenge. It rotates on every verified status, on admission and when the window expires, so evidence collected before a loss cannot reconnect afterwards.
- `lockdown:present-session-status` verifies the signature, the binding (exam/schedule, candidate, attempt, lockdown, device challenge, policy id/version), the exact challenge and validity (`issuedAt <= now < expiresAt`, at most 120 s, `serverTime` inside it). Trusted service time is re-anchored.
- Verified `Active` status: clears only `service-disconnected` after a fresh readiness recheck. Concurrent security reasons, `deadline-expired` (unless extended) and submission reasons are never cleared. If readiness fails the reason remains and the next poll retries.
- Deadline: a status deadline **earlier** than the admitted one is rejected as stale. A later one is a service-signed extension; it replaces the local deadline, and only then is `deadline-expired` cleared (if the new deadline is in the future by trusted service time). Reconnection alone grants no time. Offline expiry suspends with `deadline-expired` and follows the existing durable pending-submission path; nothing claims success.
- `Submitted`: editing stays closed (`submission-reconciliation`); release still requires a verified signed receipt. `Cancelled` or `revoked: true`: editing closes and restrictions release as an interruption (`attempt-cancelled` / `binding-revoked`).

## Document (`purpose: "exam-status"`, schemaVersion 1)

`examId`, `candidateId`, `attemptId`, `lockdownId`, `deviceChallenge`, `policyId`, `policyVersion`, `challenge` (the echoed one-use challenge), `attemptState` (`Active` | `Submitted` | `Cancelled`), optional `revoked`, `issuedAt`, `expiresAt`, `serverTime`, `deadline` (epoch ms). Ed25519 over `LearnAble/exam-status/v1\n<keyId>\n<canonical payload>`, same envelope as other signed documents.

Request: `POST /exam-session-status` with the admission binding plus `attemptId` and `statusChallenge`. The service must be read-only here: it never creates, submits or finalizes anything. `4xx` means reachable but refused. Network failure, timeout and `5xx` count as unreachable.

## Development fixture

`node fixtures/policy-service/server.mjs` implements the endpoint with the development key. Scenario controls (loopback only, development only): `POST /dev/outage?seconds=N`, `POST /dev/extend-attempt?candidateId=…&minutes=N`, `POST /dev/cancel-attempt?candidateId=…`. `node scripts/verify-admission-fixture.mjs` exercises them.

## Live-service dependencies (not delivered here)

The backend must implement `exam-session-status` with persisted lockdown binding, challenge echo, extension/terminal states and revocation, using the production key identity. Production trust remains empty. Windows, NVDA and real network-interruption acceptance are not performed by this ticket.
