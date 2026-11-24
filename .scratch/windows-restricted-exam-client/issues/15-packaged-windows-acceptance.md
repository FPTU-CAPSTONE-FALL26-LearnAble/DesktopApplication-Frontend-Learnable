# 15: Integrated packaged Windows acceptance

**What to build:** A presenter can demonstrate the complete packaged Windows restricted-exam flow and its recovery paths with recorded evidence of what actually works, including accessibility and explicit service/OS limitations.

**Blocked by:** 06: Restricted navigation and approved resources; 07: Single-monitor readiness and display-change suspension; 08: Clipboard, capture and browser-surface restrictions; 10: VM readiness checks; 11: Ordinary app-switching restrictions with accessibility; 12: Service-disconnection suspension and reconnection; 14: Reliable audit upload and acknowledgement.

**Status:** done — tested demo acceptance in scope; outstanding items listed in the [acceptance record](../../../docs/WINDOWS_ACCEPTANCE.md) and deferred to ticket 24

**Source:** [Accepted feature spec](../spec.md). Read its accepted decisions, glossary and linked ADRs before implementation. Preserve the confirmed public-behavior testing approach and safe-demo security boundary.

- [x] Run the integrated student path: unrestricted sign-in/pre-flight, verified policy, restriction-before-admission, answering/saving, each supported suspension/recovery, verified submission and safe release. _(dev session, fixture issuer; not packaged)_
- [x] Exercise real packaged watchdog/main/renderer/companion failures, ten-second unhealthy recovery, immutable five-minute expiry, shortcut registration conflict, repeated cleanup and Windows security/Task Manager fallback with unrelated processes preserved.
- [ ] Verify actual display hotplug/mirroring/docking and applicable wireless/virtual scenarios; forbidden-process and VM checks; keyboard switching controls; supported capture/clipboard/browser-surface outcomes and truthful unknown/optional coverage. _(partial: Win+P modes, forbidden process, capture, clipboard and keyboard passed; docking, wireless, virtual, VM and duplicate-display detection not performed)_
- [x] Verify real NVDA speech/commands, keyboard navigation, gesture fallback and approved clipboard accommodations through admission, suspended state, recovery and submission; do not treat jsdom assertions as screen-reader listening evidence. _(NVDA, Narrator, keyboard and clipboard passed in the dev session per user; low-vision and gesture-fallback not separately reported)_
- [ ] Exercise 30-second service-loss behavior, concurrent security suspension, unchanged deadlines, offline expiry, durable-work recovery and lost submission/status responses. _(partial: 30 s loss, concurrent suspension, unchanged deadline and offline expiry passed; lost submission response not performed)_
- [ ] Exercise signed policy/admission/status/receipt and online/offline staff authorization attacks; confirm separate demo signing trust cannot enter production and test actual configured service integration where available. _(partial: automated attack tests and packaged-bundle trust check passed; live service and real staff issuer not performed)_
- [ ] Verify private audit events, retries/deduplication, server receipt times where connected, retention/cap/gaps and emergency escape during audit/storage/backend failures. _(partial: automated against the in-memory fixture only; no backend)_
- [x] Run type checking, appropriate full tests, source-boundary checks and their fixtures, synchronized-UI integrity and production build; retain measured Windows acceptance results and selected Electron/Windows version details.
- [x] Clearly label fixture-backed demonstrations and record unavailable backend/staff issuer/key-distribution or institutional production dependencies as outstanding. Do not claim unperformed live-service/Windows/NVDA checks passed or certify the demo as production SEB-equivalent.
- [x] Confirm no persistent OS policy changes, orphaned hooks or unintended student data deletion remain after the demonstration. Completion establishes tested demo acceptance within scope, not production rollout authorization. _(user-reported after emergency exit; no leftover processes)_

## Comments

- 2026-11-04: Published after the user approved the 15-ticket breakdown and blocking edges. Ready-for-agent denotes triage readiness; start only after the listed blockers are complete. No implementation or runtime acceptance is implied by this publication.

- 2026-11-12: Partially completed by an agent. Automated gates and real separate-process recovery (including window restrictions) were measured and recorded in [Windows acceptance](../../../docs/WINDOWS_ACCEPTANCE.md); `npm run test:package-trust` now proves development trust is absent from the build and packaged asar. Checklist items needing an interactive packaged session (display scenarios, keyboard controls, capture/clipboard, NVDA/Narrator, live backend) were **not performed** and stay unchecked. The packaged client cannot run the signed demo flow because production trust is empty by design. Ticket remains open until a human completes the Windows/NVDA pass.
- 2026-11-12: Closed as tested demo acceptance. Measured and user-reported results, found-and-fixed issues and the outstanding list are in [WINDOWS_ACCEPTANCE.md](../../../docs/WINDOWS_ACCEPTANCE.md). Packaged client, live backend and real signing are deferred to ticket 24. This is not production authorization or SEB equivalence.
