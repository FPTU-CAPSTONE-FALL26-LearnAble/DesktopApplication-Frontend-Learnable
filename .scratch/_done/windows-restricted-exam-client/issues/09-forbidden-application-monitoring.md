# 09: Forbidden-application readiness and monitoring

**What to build:** A student sees which forbidden application must be closed before entry, or why an active attempt has been suspended, without the client terminating unrelated software.

**Blocked by:** 05: Staff-authorized exit and security resumption.

**Status:** ready-for-agent

**Source:** [Accepted feature spec](../spec.md). Read its accepted decisions, glossary and linked ADRs before implementation. Preserve the confirmed public-behavior testing approach and safe-demo security boundary.

- [x] Package a standard-user native companion and connect bounded authenticated observations to main, pre-flight and the student UI; do not install an administrator service.
- [x] Use fixed executable resolution, verified process ownership, restricted per-launch communication and allowlisted message shapes; expose no web-facing command, process-ID termination or arbitrary-path API.
- [x] Match verified policy to observed applications with explicit identity/visibility limits; a process name alone is not strong proof. Unknown required inspection blocks entry rather than passing.
- [x] Ask the student to close forbidden applications. Preserve NVDA, approved assistive tools, OS/security processes and all unrelated applications; do not automatically kill forbidden apps.
- [x] Block entry for detected forbidden applications and suspend an admitted attempt on later detection. Require restored readiness and staff authorization to resume.
- [x] Tie companion controls/resources to the recovery lease; companion failure follows required-capability policy and emergency cleanup terminates only verified owned client processes.
- [x] Emit minimal policy-match observations instead of a full uploaded student application inventory; collect no command-line secrets.
- [ ] Test observations and companion failure through the public lifecycle, then verify real process start/close and accessible recovery in packaged Windows with unrelated/security/assistive applications preserved.

## Comments

- 2026-11-04: Published after the user approved the 15-ticket breakdown and blocking edges. Ready-for-agent denotes triage readiness; start only after the listed blockers are complete. No implementation or runtime acceptance is implied by this publication.
- 2026-11-12: Implemented in `src/main/processes/*` and `native/exam-companion` (standard-user C# companion, per-launch secret over inherited pipes, parent-pid check, lease-bound lifetime, name-only inputs, MATCH-only outputs). Automated: lifecycle tests through the lockdown bridge, protocol-client tests with a fake child, and real-process tests (start/close a probe, OS-directory process ignored, lease expiry, wrong-owner refusal). Not yet done: packaged-Windows run with NVDA/security/unrelated apps preserved and accessible-recovery verification (last checklist item stays open). Identity limit: a match is `verified` only for a same-user process whose readable image file name equals the listed name outside the Windows directory; no signature check, so a renamed binary is not detected.
