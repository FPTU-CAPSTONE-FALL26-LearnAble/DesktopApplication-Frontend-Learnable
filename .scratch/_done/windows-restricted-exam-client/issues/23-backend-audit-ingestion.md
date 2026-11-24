# 23: Deliver lockdown audit events

**What to build:** To be decided: where lockdown audit events go when the backend has no ingestion endpoint and cannot be changed.

**Blocked by:** [14](14-audit-upload-and-acknowledgement.md), [18](18-protected-admission-and-attempt-binding.md)

**Status:** resolved by descoping ([ADR 0011](../../../docs/adr/0011-keep-lockdown-audit-local-without-backend-ingestion.md))

**Source:** [Backend integration and delivery gates](../spec.md#backend-integration-and-delivery-gates)

Needs a decision. The backend has no audit ingestion or scoped review endpoint; its audit log is internal. Candidate approaches: (a) keep the private bounded local audit and the fixture upload client from tickets 13 and 14, and state that reviewers cannot see events; (b) a user-initiated export of the local audit for staff; (c) defer until the backend can ingest events.

- [x] Decide between the approaches above and record what reviewers can and cannot see. Chose (a): reviewers see nothing.
- [x] Whichever is chosen, preserve the privacy boundary, retention independent of answer journals and recordings, and emergency escape during audit failure.

## Comments

- 2026-11-09. Published after the user approved the backend integration breakdown. This entry records planned work and acceptance criteria.

- 2026-11-13. Revised after the decision that the backend cannot be changed. The backend offers no policy, admission, receipt-signing, status-signing, staff or audit-ingestion endpoints, so signed server evidence is unavailable. Main instead makes the authenticated HTTPS calls itself (see the new ADR) so the renderer cannot supply forged results. This is a weaker guarantee than backend-signed evidence and the ADR must say so.

- 2026-11-13. Decision: option (a). Production keeps the private bounded local audit and creates no uploader; the ticket 14 client and fixture remain as a tested contract. Reviewers cannot see events. Recorded in ADR 0011.
