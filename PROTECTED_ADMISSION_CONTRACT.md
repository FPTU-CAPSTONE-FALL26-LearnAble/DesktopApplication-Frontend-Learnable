# Protected admission and reversible window session

Ticket: `.scratch/windows-restricted-exam-client/issues/03-protected-admission-and-fullscreen.md`.

## Ownership and delivery boundary

Main owns Idle → Pre-flight → Arming → Admitting → Active, security suspension, and Releasing → Released. Renderer transports evidence and owns questions, answers and durable submission. Restriction release never changes an attempt to submitted. The legacy `exam:started` and `exam:submitted` notifications remain inert.

Only the demo profile can arm this version: the independently accepted recovery harness is mandatory. Student-owned production sessions fail closed until their non-demo recovery/control dependencies are implemented. Production bundles still have an empty trust store; development keys are not production authority. This is not a complete exam security deployment.

Sign-in and policy review retain the ordinary window. Immediately before admission main consumes/rechecks the verified pre-flight, starts or reuses the one immutable demo recovery lease, removes the window menu, disables ordinary close/minimize/maximize/resize, and enters fullscreen. Fullscreen hides the ordinary frame; no persistent native frame/shell style is changed. Each mutation records its inverse before applying it. Release restores in reverse order and isolates failures; an unrestorable owned window is destroyed. Cancellation during asynchronous fullscreen entry rolls back synchronously before the recovery watchdog is stopped.

Unexpected fullscreen/minimize/control loss suspends an active attempt; pre-admission failure releases. Focus changes are bounded main-sourced observations and do not suspend. Full-document navigation during restrictions is denied; unavoidable document replacement releases. Popups cannot launch an external browser during restrictions. Full resource/redirect policy and native keyboard/display/clipboard/capture controls belong to their subsequent tickets; missing native capabilities remain unknown, and required unknown checks block entry.

The player receives `canAnswer` only from the typed main state. It stays mounted on suspension/release so real autosave queues and work survive. The signed deadline overrides an unsigned session deadline. A main timer also disables answering at that deadline. Signed submission receipt verification, staff resume and durable security audit are separate tickets; this implementation offers no renderer-requested normal unlock or security resume.

## Bridge protocol

`window.learnable.lockdown` exposes named `getState`, `requestEntry`, `presentAdmission`, `admissionFailed`, `emergencyExit` and removable `onState` subscriptions. Requests bind a UUID `requestId`, and a `lockdownId` after arming. Entry also supplies the one-use `preflightId`. Main generates the lockdown identity and fresh 256-bit device challenge and freezes exam/candidate/policy bindings from verified policy.

State includes a monotonically increasing sequence, phase, bindings, immutable demo deadline (Windows uptime milliseconds), verified admission or null, and `canAnswer`. Admission/service UTC values are epoch milliseconds. Renderer rejects older state sequences and defaults to no answering until state is available. Emergency controls remain outside routing.

Every handler checks the exact current window, web contents, main frame and canonical document protocol/host/path/query. Hash routing does not confer another document identity. Strict schemas reject extra fields, invalid identities and oversized evidence. A per-launch cache permits at most 128 operation identities, coalesces retries and rejects reuse with a changed operation/payload. Retries return current state after the original result so a cached Active response cannot reopen a suspended/released attempt. Errors are bounded `DENIED`/`UNAVAILABLE` responses without signature/token details. State subscriptions replace previous subscriptions and can be removed. Pre-flight refresh and renderer preview entry are refused once the restriction lifecycle begins.

One launch has one restriction entry identity and one recovery lease. A second launch only focuses/restores the existing window; it cannot invoke entry or replace policy. A released demo requires restart, fresh readiness and service reconciliation of the existing attempt.

## Signed admission service contract

Renderer sends authenticated `POST /exam-admission` with exactly:

```json
{
  "examId": "enrollment-id",
  "candidateId": "authenticated-candidate-id",
  "policyId": "approved-policy-id",
  "policyVersion": 1,
  "lockdownId": "main-generated-uuid",
  "deviceChallenge": "64-lowercase-hex-characters",
  "policyChallenge": "64-lowercase-hex-from-verified-policy"
}
```

The issuer must independently authenticate candidate/enrollment, lecturer opening, current policy/version, eligibility and deadline. Do not trust renderer-supplied identity as authentication. In this client's existing enrollment API, the policy `examId` is the selected enrollment identity; an issuer must resolve it to the actual exam/sitting.

The operation is idempotent by lockdown identity and by the candidate's existing exam attempt. Atomically consume `policyChallenge` from the current authenticated policy retrieval for this operation; it cannot authorize another lockdown. A changed lockdown after client restart requires a fresh policy challenge and must reconcile the existing attempt, retain its session/attempt/deadline, and bind fresh evidence to the new lockdown/challenges. Reusing a lockdown identity with changed payload is rejected. Persist this deduplication transactionally in production; an in-memory map is insufficient.

After a failed/lost admission response renderer calls `POST /exam-admission-status` with the identical binding. That operation must never create an attempt. It returns signed evidence for the existing operation or an unavailable/not-found outcome. Renderer never repeats creation after ambiguity. If both calls fail, it requests release and shows reconciliation-required recovery. Main independently releases an Admitting session after 15 seconds, even if renderer transport is stuck. No renewed lease or second attempt is authorized in that process.

Both successful operations return the same envelope shape as policy: `{ keyId, payload, signature }`. `payload` is strict canonical JSON (recursively sorted object keys, original array order, no whitespace); Ed25519 signs UTF-8:

```text
LearnAble/exam-admission/v1\n<keyId>\n<payload>
```

The decoded payload has exactly `schemaVersion: 1`, `purpose: "exam-admission"`, the seven request fields, `sessionId`, `attemptId`, `issuedAt`, `expiresAt`, `serverTime`, and `deadline`. The signature is canonical 64-byte base64. The envelope is capped at 24,000 payload characters/bytes; HTTP transport caps the complete response at 32,768 bytes and five seconds per call. Signed identity strings are bounded to 128 restricted characters.

Main verifies pinned Ed25519 trust, purpose/version, canonical encoding, all frozen policy/scope/challenge bindings, an unexpired current policy at admission, issuance not in the future, evidence expiry after issuance and no more than 120 seconds later, server time inside that validity interval, and a deadline after server time/current monotonic-anchored UTC. An admitted session/attempt cannot be replaced by another document. Clock validity uses the process-start wall clock plus Windows uptime, so later wall-clock edits do not extend it; this is not device time attestation. The authoritative service must enforce the deadline independently.

Production dependencies remain unavailable: authenticated admission/status endpoints with transactional attempt reconciliation, issuer/staff signing, pinned institution key distribution/rotation, and cross-service session/deadline agreement. No unsigned legacy response or fixture is accepted as production evidence.

## Development fixture

Start `node fixtures/policy-service/server.mjs`; set `VITE_POLICY_FIXTURE=true` and restart `npm run dev`. Development policy trust/CSP remain gated by the Vite serve build. Review policy in the exam-start screen and acknowledge warnings before protected entry. `/preflight` remains a restriction-free preview whose recheck consumes its own pre-flight identity.

The local fixture uses the published development-only key and purpose-separated signatures for policy/admission; it has no real candidate authentication. It keeps at most 128 in-memory operation bindings, returns the same attempt/session/deadline across status checks and desktop restarts, and never creates in the status endpoint. Restarting the fixture loses that memory. It must never be deployed as a production issuer. Its generated sessions can use the existing MSW question/save demo; it does not provide a real backend exam or durable service acceptance.

Run `node scripts/verify-admission-fixture.mjs` for isolated ephemeral-port HTTP, signature and same-attempt/deadline reconciliation checks.

## Validation and manual limits

Automated bridge tests cover signed authority/binding attacks, wrong frames/documents/payloads, coalesced retries, stale identities, arming/recovery failures, focus observations, suspension and admission timeout. Renderer admission tests exercise a lost service response without another creation request. Existing player integration retains real IndexedDB/autosave/submission coordination while suspending editing.

Run `npm run build:watchdog` then `node scripts/verify-recovery.mjs --window-restrictions` outside the Windows filesystem sandbox. The owned hidden Electron sessions exercise actual window flags/menu/fullscreen and the production watchdog adapter. Scenarios include partial acquisition rollback, cancellation during arming, repeated emergency cleanup, hung main/renderer, watchdog loss and the real immutable five-minute cap. A separate unrelated sentinel must survive. Results are written to ignored `out/recovery-acceptance/window-results.json`. Forced process exit removes process-local window restrictions; no OS hook or persistent policy is installed.

The prior ticket's user-reported OS fallback/shortcut/NVDA acceptance remains recorded in `RECOVERY_ACCEPTANCE.md`. New visible fullscreen/Alt+F4/minimize/resize/menu behavior, NVDA in the new entry flow and packaged interactive acceptance still require human checks; hidden automated sessions do not certify those interactions. Do not inherit an earlier manual result as acceptance of new controls.

Final Windows automated run, 2026-11-04: Windows 11 Home build 26200, Electron 36.3.1. Partial rollback passed (1,756 ms), cancellation during arming passed (1,822 ms), repeated emergency release passed (1,839 ms), hung main recovered (10,071 ms), hung renderer recovered (10,092 ms), watchdog termination restored controls (1,623 ms), and fixed expiry recovered (299,989 ms). All unrelated sentinels survived. Chromium reported cache-access warnings during overlapping disposable sessions; every scenario met the recovery criteria. These measurements retain the prior 9.5–15 second hang and 298–305 second fixed-expiry scheduling tolerances.

Standards review: two findings (monotonic observation timing and API-owned pre-flight handoff) fixed and re-reviewed with zero outstanding findings. Spec review: zero findings, with the manual/production limitations above retained.

Final validation: 63 test files / 454 tests passed outside the sandbox (the existing token-vault tests require Windows temporary-file writes). Typecheck, production build, source-boundary checks and all nine checker fixtures, synchronized-UI integrity, and whitespace checks passed. The isolated HTTP/signature/reconciliation smoke also verified one-use policy challenge consumption. Production output contains an empty pinned-key map and no development public/private keys; the production renderer has no fixture HTTP CSP allowance.
