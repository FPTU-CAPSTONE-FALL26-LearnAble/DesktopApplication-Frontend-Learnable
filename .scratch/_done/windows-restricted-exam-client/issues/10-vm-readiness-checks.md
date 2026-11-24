# 10: VM readiness checks

**What to build:** A student receives an honest VM-readiness result and cannot enter when virtualization is detected or required verification cannot be completed.

**Blocked by:** 09: Forbidden-application readiness and monitoring.

**Status:** ready-for-agent

**Source:** [Accepted feature spec](../spec.md). Read its accepted decisions, glossary and linked ADRs before implementation. Preserve the confirmed public-behavior testing approach and safe-demo security boundary.

- [x] Extend the existing companion with bounded documented VM signals and connect them through main to accessible pre-flight results; do not create another privileged web API.
- [x] Classify detected, not detected and unknown separately. Detected VM violates the agreed policy; unknown blocks required verification and warns only when explicitly optional in demo policy.
- [x] Explain heuristic limitations, possible false positives and evasion without presenting non-detection as proof of an untampered device.
- [x] Keep student-readable feedback and audit metadata minimal; do not upload unnecessary hardware identifiers or a broad device fingerprint.
- [x] Maintain standard-user execution, existing companion authentication, required-control failure handling and all independent demo recovery paths.
- [ ] Test known positive/negative/unknown observations and policy combinations through pre-flight. Verify supported physical/virtual Windows environments and record actual uncertainty rather than inventing coverage.

## Comments

- 2026-11-04: Published after the user approved the 15-ticket breakdown and blocking edges. Ready-for-agent denotes triage readiness; start only after the listed blockers are complete. No implementation or runtime acceptance is implied by this publication.

- 2026-11-12: Implemented in `src/main/vm/observer.ts` (classifier), the existing companion (`VM` command, registry-based markers: firmware vendor/model strings and guest-side driver services; no new web API, standard user, same per-launch-secret channel) and `src/main/index.ts` (pre-flight and entry recheck). Detected = fail + forbidden (blocks even when optional); not-detected = pass with limitation text ("not proof"); incomplete or failed reads = unknown (required blocks, optional warns). Only marker kinds and a completeness flag cross the channel; no hardware strings or fingerprint. Automated: lifecycle tests through pre-flight/entry (`vm.test.ts`), protocol tests with a fake child, and a real-process shape test. Not done: the last checklist item's supported-environment runs. Actual evidence so far: one physical Lenovo laptop (Windows 11) reads not-detected/complete. An earlier probe flagged it through the `vmci` service (installed by VMware on the *host*), so host-side components were removed from the guest-driver list; this shows false positives are real. Not tested: any VM (VMware, VirtualBox, Hyper-V guest, QEMU), a Windows host with Hyper-V/VBS, or evasion. Known gaps: hypervisor-present CPUID bit is deliberately not used (set on VBS hosts); markers are registry strings and can be spoofed or absent in a hardened/renamed guest.
- 2026-11-12 (review follow-up): firmware/model markers now match whole words only, so short tokens like "xen"/"kvm" cannot fire inside unrelated OEM strings (not yet tested against real VM guests). VM state is checked at pre-flight and the entry recheck only, not monitored after admission. No VM audit event is emitted yet; the pre-flight result carries the verdict, and audit emission is left to the audit tickets (13/14).
