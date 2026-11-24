# 03: Protected admission and fullscreen session

**What to build:** A student enters a fullscreen restricted session immediately before verified exam admission, with safe rollback if entry fails and no duplicate attempt after ambiguous service responses.

**Blocked by:** 02: Signed exam policy and pre-flight results.

**Status:** ready-for-agent

**Source:** [Accepted feature spec](../spec.md). Read its accepted decisions, glossary and linked ADRs before implementation. Preserve the confirmed public-behavior testing approach and safe-demo security boundary.

- [x] Drive Idle, Pre-flight, Arming, Admitting, Active, Suspended, Releasing and Released through a main-owned coordinator; keep restriction state separate from attempt and submission state.
- [x] Arm only after current verified policy, rechecked readiness and healthy recovery harness. Apply reversible frameless/fixed-size fullscreen controls and ordinary close/minimize/resize restrictions only during the restriction lifecycle.
- [x] Require signed admission evidence bound to exam, candidate, exam session, attempt, lockdown, device challenge and policy version, with authoritative time/deadline; reject forged renderer exam-start assertions.
- [x] Activate answering only after restrictions and verified admission are established. Roll back partially acquired controls in reverse order on failure; failed or ambiguous admission reconciles any existing session without creating another attempt.
- [x] Acquire single-instance protection early; a second launch cannot replace active policy, navigate the exam, create an attempt or reset the demo lease.
- [x] Authorize IPC by exact current window/main frame/document, payload, session and transition; support bounded idempotent retries and removable state/event subscriptions.
- [x] Monitor unexpected fullscreen/focus changes. Brief focus loss produces an observation without automatic suspension; required-control failure enters the coordinator's suspension path.
- [x] Deliver the admission service contract and development signer/fixture; identify unavailable production admission/signing dependencies rather than simulating production acceptance.
- [x] Test the complete bridge-to-admission flow, input/sender attacks, duplicate requests, partial rollback, second launch and failure paths. On Windows prove all new window restrictions release via emergency/watchdog paths before proceeding.

## Comments

- 2026-11-04: Published after the user approved the 15-ticket breakdown and blocking edges. Ready-for-agent denotes triage readiness; start only after the listed blockers are complete. No implementation or runtime acceptance is implied by this publication.


- 2026-11-04 implementation: delivered the main-owned demo restriction lifecycle, reversible fullscreen/window/menu controls, cancellation-safe reverse rollback, signed admission and one-use policy/device challenge binding, bounded idempotent bridge operations and removable state subscriptions. Existing exam-day entry now uses protected admission; player suspension retains real autosave/persistence and the signed deadline. Ambiguous service responses use status reconciliation without another creation request. See [protected admission contract](../../../PROTECTED_ADMISSION_CONTRACT.md). Production trust remains empty pending external issuer/admission/key-distribution dependencies; native controls and signed normal release/resume remain subsequent tickets.

- Windows validation 2026-11-04: actual owned hidden Electron sessions passed partial rollback, cancellation while arming, repeated emergency release, hung main (10,071 ms), hung renderer (10,092 ms), watchdog termination (1,623 ms), and immutable five-minute expiry (299,989 ms). Every unrelated sentinel survived. New visible fullscreen/Alt+F4/window interaction, packaged UI and NVDA manual checks remain unperformed; prior manual recovery acceptance is not reused as acceptance of new controls.

- Review: Standards findings (monotonic observation timing and misplaced pre-flight handoff) fixed and re-reviewed; zero outstanding Standards findings. Spec review: zero findings. Validation details are recorded in PROTECTED_ADMISSION_CONTRACT.md.

- Final validation: 63 files / 454 tests passed outside the sandbox; typecheck, production build, package boundaries and nine checker fixtures, UI sync integrity and whitespace checks passed. Isolated admission HTTP/signature/challenge-consumption/reconciliation smoke passed. Production trust remains empty and development keys/fixture CSP are absent from production output.
