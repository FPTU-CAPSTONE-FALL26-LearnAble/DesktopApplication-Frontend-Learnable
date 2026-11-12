# Protected submission and recovery

The Windows client uses its existing answer queues and submission journals. The ordinary backend path preserves revisioned final answers, operation IDs, operation status, and receipt reconciliation. The isolated development issuer drives the legacy exam player's existing IndexedDB autosave and durable submission intent with synthetic questions. Protected demo submission intent and acknowledgements use strict IndexedDB transactions. Neither path uses renderer notifications to authorize fullscreen release.

## Signed submission status

After recovering a service receipt, the renderer sends a read-only `POST /exam-submission-status` with `attemptId` and the original admission request binding (`examId`, `candidateId`, `policyId`, `policyVersion`, `lockdownId`, `deviceChallenge`, and `policyChallenge`). The service looks up the persisted receipt and returns 404 if there is no matching binding or receipt. Retrying this lookup cannot submit an attempt or finalize an expired one. The ordinary exam service owns deadline finalization.

The response uses the existing bounded signed-document envelope. Ed25519 signs UTF-8 `LearnAble/exam-submission/v1\n<keyId>\n<payload>`. The canonical payload includes the request binding, `schemaVersion: 1`, `purpose: "exam-submission"`, `sessionId`, `deadline`, `receiptId`, `status: "Submitted"`, `reason` (`Student` or `Deadline`), `submittedAt`, `finalizedAt`, `issuedAt`, and `expiresAt`. Times are epoch milliseconds. Deadline receipts record the assigned deadline as submission time. A fresh signature can bind the same durable receipt to a new verified lockdown after restart.

The typed `lockdown.presentSubmission` bridge verifies the signature, purpose, time, outcome, and original admission bindings in main before releasing. A repeated presentation is idempotent. Receipt verification has a separate request budget from emergency exit. Local expiry closes editing and starts durable submission or deadline reconciliation. Emergency exit and watchdog timeout release controls independently. A late receipt cannot change the reason for an interruption. Work that reached durable local storage remains available after forced exit, and unsaved in-memory edits may be lost.

## Run the development fixture

Run `node fixtures/policy-service/server.mjs` and start the desktop in development with `VITE_POLICY_FIXTURE=true`. Sign in with the mock account and follow **Review signed exam policy and readiness**. Choose a synthetic exam ID, retrieve the signed policy, and acknowledge the recovery rules. Restart the desktop and revisit pre-flight to look up the existing exam scope and recover it with fresh policy. If Windows cannot decrypt the saved sign-in after a forced stop, clear the saved sign-in and authenticate as the same candidate. Recovery binds the same attempt and deadline through `POST /exam-admission-recover`, which cannot create an attempt. Signed admission that includes `status: "Submitted"` enters with editing closed and waits for a fresh signed receipt.

Keep the fixture process running through a desktop restart. It holds synthetic attempts, answers, and receipts in memory. Use an isolated desktop profile when resetting the fixture. `POLICY_FIXTURE_ATTEMPT_MS` can shorten the synthetic attempt deadline for expiry exercises.

- `node scripts/verify-admission-fixture.mjs` exercises admission, idempotent submission and signed receipt recovery over loopback.
- `npm run build:watchdog` followed by `node scripts/verify-submission-restart.mjs` launches disposable Windows Electron sessions using loopback ports 4319 and 5173. It exercises a pending save and durable submission intent, forced process termination, restart, a lost submit response, verified release and terminal recovery. The acceptance harness uses an isolated profile under `out/`.

Production requires an authenticated issuer that binds the actual schedule, enrollment, candidate, attempt and policy, signs the backend's persisted receipts, and issues fresh authorized status. Production trust remains empty. The fixture uses a publicly available development key and synthetic data. It provides no production signing or staff authorization.

## Signed session status and connectivity

`POST /exam-session-status` signs the attempt state, deadline and the caller's one-use `statusChallenge`. For disconnection exercises use `POST /dev/outage?seconds=45` (503s), `POST /dev/extend-attempt?candidateId=<id>&minutes=5` and `POST /dev/cancel-attempt?candidateId=<id>`. See `docs/SESSION_STATUS_CONTRACT.md`.
