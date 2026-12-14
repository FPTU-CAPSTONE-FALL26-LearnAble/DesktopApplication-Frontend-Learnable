# 07: Single-monitor readiness and display-change suspension

**What to build:** A student is checked for the permitted monitor setup before entry and sees a preserved, suspended attempt if a forbidden display appears during the sitting.

**Blocked by:** 05: Staff-authorized exit and security resumption.

**Status:** ready-for-agent

**Source:** [Accepted feature spec](../spec.md). Read its accepted decisions, glossary and linked ADRs before implementation. Preserve the confirmed public-behavior testing approach and safe-demo security boundary.

- [ ] Connect real display enumeration and change observations to pre-flight, immediate pre-arming recheck and the active main-owned coordinator.
- [ ] Evaluate physical topology where logical display enumeration cannot establish mirrored-output compliance; classify uncertain results honestly instead of treating one logical display as proof of one physical output.
- [ ] Block entry for confirmed forbidden displays and required verification failures; explicitly optional unknown coverage remains a visible warning under demo policy.
- [ ] Observe display addition/removal/metrics changes, including docking, and suspend answering on forbidden attachment without physically disabling outputs or discarding work.
- [ ] After readiness is restored require staff-authorized resume; removal alone does not clear a security suspension or alter the deadline.
- [ ] Render accessible explanation and recovery state, emit minimal display-change evidence, and retain emergency/watchdog/OS escape throughout.
- [ ] Test injected display observations through the primary application seam, then verify actual packaged Windows hotplug, mirroring, docking and applicable wireless/virtual outputs. Document coverage and unknown cases.

## Comments

- 2026-11-04: Published after the user approved the 15-ticket breakdown and blocking edges. Ready-for-agent denotes triage readiness; start only after the listed blockers are complete. No implementation or runtime acceptance is implied by this publication.

