# 05: Staff-authorized exit and security resumption

**What to build:** A student sees why answering is suspended, and authorized staff can resume a ready session or release restrictions using session-specific credentials, including offline recovery when trusted time is available.

**Blocked by:** 03: Protected admission and fullscreen session.

**Status:** ready-for-agent

**Source:** [Accepted feature spec](../spec.md). Read its accepted decisions, glossary and linked ADRs before implementation. Preserve the confirmed public-behavior testing approach and safe-demo security boundary.

- [ ] Represent concurrent suspension reasons and disable answer editing without discarding work. A controlled explicit demo observation can trigger the security path for this slice; expose no generic production command to fabricate privileged transitions.
- [ ] Require restored readiness and valid staff resume authorization before clearing a security reason; resumption does not extend the deadline or reopen expired/submitted work.
- [ ] Provide accessible suspension, staff challenge entry and exit/resume outcomes; staff exit ends restrictions without claiming submission.
- [ ] Verify signed staff authorization bound to purpose, lockdown, attempt, device-session challenge, policy, validity and nonce; atomically consume authorization identity/nonce and deny wrong-purpose/session/device, expired, malformed or replayed credentials.
- [ ] Anchor offline validity to verified server time plus monotonic elapsed time. After restart/anchor loss require fresh signed time/status for time-limited authorization; demo emergency exit still works without any credential or network.
- [ ] Define the separate staff-tool issuance/transfer contract and bounded challenge format, with development issuer fixtures; staff signing keys never reside on the student device. State any real issuer integration dependency explicitly.
- [ ] Retain the main-owned sender/frame/schema/session/rate-limit boundary and sanitize authorization failures without logging secrets.
- [ ] Test authorized and denied complete suspension/resume/exit flows through the public boundary, including concurrent reasons, clock changes, nonce replay, offline success and uncertain-time rejection. Existing watchdog and OS escape routes continue to work.

## Comments

- 2026-11-04: Published after the user approved the 15-ticket breakdown and blocking edges. Ready-for-agent denotes triage readiness; start only after the listed blockers are complete. No implementation or runtime acceptance is implied by this publication.

