# 21: Staff exit and resume for one session

**What to build:** Staff-authorized exit and resume are descoped for production because the backend cannot issue staff authorizations (see [ADR 0009](../../../docs/adr/0009-no-staff-authorization-without-backend-support.md)). A student recovers from a security suspension with the emergency exit or a restart, and the same attempt is re-read before editing.

**Blocked by:** [20](20-signed-status-and-authorized-deadline.md)

**Status:** done

**Source:** [Backend integration and delivery gates](../spec.md#backend-integration-and-delivery-gates)

- [x] Decide between the approaches and record the trust model and its limits: descope (ADR 0009).
- [x] The production build pins no staff keys: no challenge is published, no staff code entry is shown, and staff resume or exit documents are refused. The student sees how to recover.
- [x] Emergency exit from a suspended session releases with `emergency-exit`, preserves the attempt, its deadline and the work, and never claims submission.
- [ ] Demonstration of exit and restart-and-reconcile on a packaged build belongs to tickets 22 and 24.

## Comments

- 2026-11-09. Published after the user approved the backend integration breakdown. This entry records planned work and acceptance criteria.

- 2026-11-13. Revised after the decision that the backend cannot be changed. The backend offers no policy, admission, receipt-signing, status-signing, staff or audit-ingestion endpoints, so signed server evidence is unavailable. Main instead makes the authenticated HTTPS calls itself (see the new ADR) so the renderer cannot supply forged results. This is a weaker guarantee than backend-signed evidence and the ADR must say so.

- 2026-11-13. Decided to descope (approach a). Staff authorization stays demo-only; production recovery is the emergency exit plus restart-and-reconcile. Ticket 22 owns the production recovery controls.
