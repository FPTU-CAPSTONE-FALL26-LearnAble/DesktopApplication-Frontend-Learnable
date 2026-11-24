# Signed policy and pre-flight (ticket 02)

Sign-in, device checks and policy review remain outside kiosk. Open **Review signed exam policy and readiness** in the recovery banner after sign-in, select an exam ID, retrieve the policy, review the read-only rules and acknowledge the explanation before rechecking. Candidate identity comes from the signed-in account. The issuer must independently authenticate the bearer token and authorize the requested exam/candidate; client-provided scope is never proof of eligibility.

This ticket supplies a restriction-free preview. Its `preflight.requestEntry` consumes readiness and rechecks observations; it returns `restrictionsEnabled: false` and `admissionAvailable: false` in every case. `eligible` describes readiness only. It neither arms controls nor creates an exam session. Ticket 03 now integrates the separate `lockdown.requestEntry` operation into exam-day entry; see [PROTECTED_ADMISSION_CONTRACT.md](PROTECTED_ADMISSION_CONTRACT.md). This preview must not be represented as a secured exam client.

## Retrieval and signing

Production HTTP contract: authenticated `GET /api/v1/exam-policy?examId=…&candidateId=…` (relative to the existing API base URL). Return `Cache-Control: no-store` and a JSON envelope `{keyId, payload, signature}`. Respond 401/403 for unauthenticated or unauthorized scope, 409 for unavailable policy and 503 if signing is unavailable. No redirects or caller-selected issuer/key URLs are part of the contract. The renderer transports evidence; main alone verifies it. Transport is bounded to 32,768 bytes and ten seconds. Main bounds the UTF-8 signed payload to 24,000 bytes before parsing.

`src/shared/contracts/preflight.ts` defines the strict version-1 schema, field lengths, list bounds, capability inventory, profile, navigation/resource categories, forbidden applications, assistive tools, clipboard accommodations and exit rules. Every capability must occur exactly once. Navigation strings are declarative exact URL rules, not host-prefix matches or executable patterns; enforcement and approved-resource isolation belong to the resource-policy ticket. No navigation permission is granted by this preview.

The only signature algorithm is Ed25519, verified by Node's maintained `node:crypto` implementation against pinned public keys. `signature` is standard padded base64 for 64 signature bytes. Sign these UTF-8 bytes, including the two literal LF separators:

```text
LearnAble/exam-policy/v1\n<keyId>\n<payload>
```

`payload` is deterministic JSON: recursively sort object keys by JavaScript UTF-16 lexical order; preserve array order; encode strings and scalar values with `JSON.stringify`; omit whitespace. Only the strict schema's finite integers, booleans, strings, arrays and objects are allowed. Main parses and validates, reconstructs this encoding, and requires byte equality. Duplicate JSON keys, extra fields, alternate number encodings, unsupported versions/purposes, noncanonical documents, wrong keys, wrong scope and tampering are denied. Keys have no caller-selected algorithm, remote location or trust root.

`issuedAt` and `expiresAt` are integer UTC epoch milliseconds. Policy validity is at most 300,000 ms, cannot begin in the future, and must not have expired. The service generates a cryptographically random 32-byte lowercase-hex `challenge` for this authenticated retrieval. The client accepts a challenge once in the current process and bounds its live challenge cache to 128; entry consumes a random main-issued pre-flight identity atomically before asynchronous rechecking. Failed rechecks require a fresh retrieval. Invalid refreshes invalidate old readiness. Expiry is checked again after observations. Restart cannot turn a policy into an admission credential: later admission must atomically consume the service's stored challenge with candidate, exam, policy/version and device-session bindings. The production service must enforce its own one-use challenge and expiry independently of this client cache.

The initial policy-validity clock uses system UTC anchored to OS monotonic uptime at startup, avoiding later wall-clock rollback in the same process. It is not trusted service time, device attestation or protection from a local administrator. Offline staff authorization remains unavailable until the signed service-time/session-status ticket establishes its trusted-time anchor.

## Readiness and recovery

Each check reports pass/fail/unknown with coverage detail and required/optional status. Missing observations are **unknown**, never pass. Required fail/unknown blocks readiness. Optional fail/unknown remains visible as reduced-protection warnings. Confirmed VM, extra-display and forbidden-application findings block even optional demo policies. No observations come from renderer assertions. All native/device restriction observations are currently unavailable, including clipboard clearing; no clipboard or global Windows state is changed here. The existing camera/speaker/gesture device results keep their separate meaning.

Policy review explains current-clipboard clearing, copy/paste accommodations, reduced protection, five-minute demo cap, emergency button/shortcut, Windows security and Task Manager fallback, and unsaved-edit risk. Recovery does not establish submission. The existing independent watchdog and emergency controls remain unchanged.

## Isolated development service

Run `node fixtures/policy-service/server.mjs` in a separate terminal. Set `VITE_POLICY_FIXTURE=true` in the local development environment and run `npm run dev`. The service listens only on `127.0.0.1:4319`; allowed development browser origins are localhost/127.0.0.1 port 5173. It intentionally authenticates nobody and signs any syntactically valid scope. All capabilities are optional and unknown: this fixture demonstrates warnings, never real protection. Its committed private key is public test material, not a staff credential. Do not deploy it.

Only `electron-vite`'s `serve` configuration embeds the separate development public key. Production builds replace the pinned map with `{}`; packaged runtime also rejects development trust regardless of build mode. The renderer fixture switch and local-HTTP CSP allowance are development-only. The Electron package includes only `out/**` and `package.json`, not fixture sources/private keys. Production policy verification currently fails closed because no institution-approved key is configured.

External production dependencies remain: authenticated issuer implementation, enrollment authorization, secure staff signing-key custody, approved public-key distribution/rotation/revocation, challenge storage/atomic consumption, and institution-approved policy configuration. Add approved production public keys through a reviewed release configuration, never environment-supplied student trust roots or private keys in the desktop app.

## Validation limits

Automated tests exercise the public IPC bridge, signed policy attacks, required/optional outcomes, volatile recheck, one-use identity, expiry, untrusted frames and bounded payloads; the public UI tests cover keyboard acknowledgement, warnings, failure announcements and axe structure checks. Typecheck, full suite, source-boundary fixtures, UI sync integrity and production build are required. jsdom cannot establish actual NVDA speech or Windows enforcement; new manual policy-screen readout checks remain unperformed. Ticket 01's recorded Windows recovery acceptance still applies; no real restrictions are enabled here.

## Backend schedule policy, version 2 (ticket 17)

A student selects a real schedule in the exam list and opens **Review exam policy and device readiness** (`#/schedules/<scheduleId>/policy`). Discovery supplies only the schedule identity; it carries no enrollment ID, and the desktop never sends enrollment, institution or candidate data as authority.

Production HTTP contract: authenticated `GET /api/v1/me/exam-schedules/{scheduleId}/exam-policy` (Student role). The backend derives the candidate from the bearer token, resolves the student's own enrollment from the schedule and applies the same eligibility decision as `entry-status`: review is available while waiting for open, ready to start or in progress. Not checked in, submitted, checked out, closed or unavailable schedules answer 409 `EXAM_POLICY_INELIGIBLE`; no enrollment or unknown schedule answers 404; anonymous 401; non-student 403; missing signing configuration 503 `EXAM_POLICY_SIGNING_UNAVAILABLE`. Successful responses are `Cache-Control: no-store` and return the raw `{keyId, payload, signature}` envelope. Refusals carry no policy evidence.

Version 2 payload (`schemaVersion: 2`) replaces the fixture's `examId` with `scheduleId`, `enrollmentId` and `candidateId` (UUIDs), uses profile `student-owned`, and keeps the same signing domain `LearnAble/exam-policy/v1\n<keyId>\n<payload>`, 300 000 ms maximum validity and random 32-byte `challenge`. Main requires the scope kind to match: a schedule request accepts only version 2 for that schedule and candidate, and a fixture exam request accepts only version 1. Wrong-scope, expired, not-yet-valid, tampered and unpinned-key policies are denied. The fixture public key never verifies backend signatures: production builds pin an empty key map, development builds pin only the fixture key, and backend contract tests inject their own test-only key through the coordinator's key port.

Required and optional outcomes: input restrictions, single display, forbidden applications and clipboard clearing are required; VM detection and capture exclusion are optional. Every native observation is still unknown, so required checks block entry and optional checks show reduced-protection warnings. Camera, microphone/speaker and gesture readiness remain the local device check and are not part of the policy.

Review is restriction-free. A version 2 `demo` policy can arm and be admitted through schedule admission (see PROTECTED_ADMISSION_CONTRACT.md, ticket 18); `student-owned` policies remain refused by main. The backend now stores each issued challenge (hash only) so that admission consumes it exactly once. Production dependencies unchanged: staff key custody (`ExamPolicy:SigningKeyId`, `ExamPolicy:SigningPrivateKeyPem`), pinned public-key distribution in a reviewed release, and institution-approved policy content (navigation, forbidden applications and assistive tools are empty until configured).

Run `npm run test:contract:policy` to execute the backend test host (`DesktopPolicyContract`), export fresh cases and run the main verifier, HTTP adapter and route tests against them.
