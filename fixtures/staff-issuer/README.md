# Staff exit and resume authorization

The student app suspends answering for security reasons and shows a bounded **staff challenge code**. Authorized staff use a separate trusted device or tool to sign a short-lived authorization bound to that code, then transfer it back as a text code. Signing keys never reside on the student device; the desktop trusts only pinned public keys. Production trust for staff keys is empty (`staffKeys` is `{}` in packaged builds).

## Formats

- **Challenge** `LA-CHAL1.<base64url(JSON)>`, at most 2048 characters: `{ v: 1, lockdownId, attemptId, deviceChallenge, policyId, policyVersion, reasons[] }`. `reasons` are the security suspensions currently held. It contains no secret and no answer content.
- **Authorization** is the existing signed envelope `{ keyId, payload, signature }` (Ed25519 over `LearnAble/staff-authorization/v1\n<keyId>\n<canonical payload>`). The canonical payload holds `schemaVersion: 1`, `purpose: "staff-authorization"`, `action` (`resume` or `exit`), `authorizationId`, a 128-bit-or-longer hex `nonce`, `issuer`, `lockdownId`, `attemptId`, `deviceChallenge`, `policyId`, `policyVersion`, `reasons` and epoch-millisecond `issuedAt` / `expiresAt`.
- **Transfer** `LA-STAFF1.<base64url(JSON envelope)>`, at most 2048 characters, typed or pasted into the student app.

## What main enforces

Main verifies the signature with the pinned staff key, purpose prefix, schema, action, lockdown, attempt, device-session challenge, policy identity and version, a validity window of at most ten minutes against **trusted time**, and single use. Resume must list only security reasons currently held, those reasons must be restored, and a fresh readiness recheck must pass before the credential is consumed. Identity and nonce are recorded synchronously, so concurrent presentations cannot both succeed. A resume clears only the listed security reasons. It never clears an expired-deadline or submission-reconciliation suspension, never extends a deadline and never claims submission. Staff exit ends restrictions with reason `staff-exit` and is not a submission.

## Offline time

Admission carries signed server time; main anchors it to monotonic elapsed time. A wall-clock jump, monotonic regression or loss of the anchor makes time-limited authorizations fail with `time-uncertain` until fresh signed status (`exam-status`, same lockdown/attempt/deadline, state `Active`) re-anchors time. Signed time cannot move backwards. Restarting the app starts a new lockdown with a new challenge, so earlier authorizations cannot apply. The demo emergency exit needs no credential, network or anchor.

## Development issuer

`node fixtures/staff-issuer/issue.mjs <challenge> resume|exit [validitySeconds] [serverTimeMs]` signs with the **publicly available development key** in this folder. Development builds trust only its public half under key ID `staff-development-only`. In development press Ctrl+Alt+Shift+F11 to raise or restore a simulated forbidden application (`forbidden-process-detected`), which is the only controlled security observation for this slice. The live process check may mark it restored within a couple of seconds when no forbidden application is actually running; it exists only in unpackaged builds and has no renderer or IPC route.

The policy fixture also serves `POST /exam-session-status` for fresh signed time.

## Real issuer dependency

A production deployment still needs a staff tool and issuer service that authenticates staff, scopes exit and resume permissions per exam and room, keeps signing keys in protected storage, supports rotation, and publishes the trusted public keys with the signed release. None of that exists yet; room open, checkout and account roles alone must not authorize lockdown transitions.
