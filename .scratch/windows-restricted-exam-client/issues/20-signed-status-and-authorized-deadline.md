# 20: Reconcile connectivity and extended deadlines through main

**What to build:** A student can reconnect to the same protected attempt and receive the current server deadline without clearing an unrelated security suspension.

**Blocked by:** [12](12-connectivity-suspension-and-reconnection.md), [18](18-protected-admission-and-attempt-binding.md)

**Status:** ready-for-agent

**Source:** [Backend integration and delivery gates](../spec.md#backend-integration-and-delivery-gates)

- [ ] Main polls the existing attempt read for the deadline, status and server time. A response counts as service contact only when main itself received it; renderer reports are hints that can start an interruption, never end one. Preserve the 30-second connectivity grace period.
- [ ] Accept a later deadline only from a fresh active-attempt response and current readiness; never shorten a deadline. Exercise an approved extension between admission and snapshot retrieval and during disconnection.
- [ ] Preserve independent security suspensions. A cancelled attempt stops editing and releases as an interruption; a submitted or deadline-finalized attempt is reconciled with the authoritative outcome.
- [ ] Verify reconnection, expiry and terminal outcomes through the desktop and the existing backend test host.
- [ ] Remove challenge-bound status, replay protection and binding revocation from scope: the backend offers no equivalent.

## Comments

- 2026-11-09. Published after the user approved the backend integration breakdown. This entry records planned work and acceptance criteria.

- 2026-11-13. Revised after the decision that the backend cannot be changed. The backend offers no policy, admission, receipt-signing, status-signing, staff or audit-ingestion endpoints, so signed server evidence is unavailable. Main instead makes the authenticated HTTPS calls itself (see the new ADR) so the renderer cannot supply forged results. This is a weaker guarantee than backend-signed evidence and the ADR must say so.

- 2026-11-13 implementation. Main polls the attempt read (`pollMs`, default 10 s) and `reconcileAttempt` shares the same serialized path (`applyAttempt` in the lockdown coordinator). Only main-received responses are service contact; shorter deadlines, stale service time and mismatched attempts are refused and are not contact. Cancelled releases as `attempt-cancelled`; Submitted holds `submission-reconciliation` for the existing receipt confirmation. Tests: `attempt-polling.test.ts`. NOT done: a live run against the backend test host, and manual/NVDA checks.
