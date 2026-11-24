# 12: Service-disconnection suspension and reconnection

**What to build:** A student can survive a brief service interruption, is paused after 30 seconds without service, and resumes safely on verified reconnection without losing work or bypassing another suspension.

**Blocked by:** 04: Verified submission and interrupted-attempt recovery; 05: Staff-authorized exit and security resumption.

**Status:** ready-for-agent

**Source:** [Accepted feature spec](../spec.md). Read its accepted decisions, glossary and linked ADRs before implementation. Preserve the confirmed public-behavior testing approach and safe-demo security boundary.

- [ ] Measure exam-service reachability rather than accepting browser online/offline flags as authoritative; show accessible connection-state changes without repeated announcement noise.
- [ ] Keep answering available during the 30-second grace period when otherwise permitted, then disable editing while preserving locally retained work and retrying synchronization.
- [ ] Continue the original exam deadline throughout; expiry ends editing and follows durable pending-submission behavior without a false success claim.
- [ ] Issue a fresh main-owned challenge and verify signed session-status evidence bound to lockdown/attempt/policy with service time/deadline. Cached, forged, expired or wrong-challenge evidence cannot establish reconnection.
- [ ] Automatically clear only a connectivity reason after verified active status and valid readiness/deadline. Do not clear simultaneous security reasons, extend time or reopen expired/submitted/revoked work.
- [ ] Integrate existing answer queues and authoritative submission/status reconciliation, including lost responses, retry and remount without duplicate attempts/submission.
- [ ] Deliver the service-status signing contract and isolated development endpoint/fixture, with explicit live-service integration dependencies.
- [ ] Test just-before/at-threshold behavior, false browser online state, reconnection attacks, concurrent suspension reasons, offline expiry and preserved-work recovery through existing application/player integration seams.

## Comments

- 2026-11-04: Published after the user approved the 15-ticket breakdown and blocking edges. Ready-for-agent denotes triage readiness; start only after the listed blockers are complete. No implementation or runtime acceptance is implied by this publication.

