# 19: Release after a main-verified submission receipt

**What to build:** A student can submit or recover the outcome of the admitted attempt and leave lockdown after Electron main confirms the server receipt it fetched itself.

**Blocked by:** [04](04-verified-submission-and-recovery.md), [18](18-protected-admission-and-attempt-binding.md)

**Status:** ready-for-agent

**Source:** [Backend integration and delivery gates](../spec.md#backend-integration-and-delivery-gates)

- [x] Reuse existing save revisions, final-answer handling, durable intent and replay. After submit, main obtains the persisted receipt through its own authenticated call (the submit replay, or the attempt read) rather than from renderer-supplied data.
- [x] Recover the receipt after a lost response or restart, including backend deadline finalization, preserving pending or unapplied work in the journal.
- [x] Reject a receipt for a different attempt, schedule, candidate or lockdown, an unfinished attempt, and anything the renderer relays. Verify that an acknowledged ordinary receipt, a local expiry and a forced exit each have their own outcome.
- [ ] Test successful submission, uncertain response, deadline finalization and repeated release against the existing backend test host without duplicate finalization.
- [x] Record that the receipt is unsigned: its authority is the authenticated channel, not a signature.

## Comments

- 2026-11-09. Published after the user approved the backend integration breakdown. This entry records planned work and acceptance criteria.

- 2026-11-13. Revised after the decision that the backend cannot be changed. The backend offers no policy, admission, receipt-signing, status-signing, staff or audit-ingestion endpoints, so signed server evidence is unavailable. Main instead makes the authenticated HTTPS calls itself (see the new ADR) so the renderer cannot supply forged results. This is a weaker guarantee than backend-signed evidence and the ADR must say so.

- 2026-11-13 implementation. Main releases a schedule admission only through `confirmSubmission` (new IPC, request carries just the lockdown id): `AdmissionSource.receipt` reads the attempt and `/auth/me` read-only, and the coordinator checks schedule, enrollment, candidate, attempt, receipt attempt, deadline and times, then releases with `verified-submission`. `presentSubmission` is refused for schedule admissions; a read in flight is aborted by release; repeated and concurrent requests share one read and one release. Renderer: `verifyProtectedSubmission` calls `confirmSubmission` for schedule admissions and the copy no longer says "signed". Existing save revisions, durable intent and replay are unchanged, so pending or unapplied work stays in the journal. ADR 0008 records that the receipt is unsigned. Tests: `submission-receipt.test.ts`, `admission-source.test.ts`, `admission.test.ts`; `npm run check` passes (111 files / 1119 tests).
  - NOT done: the live run of successful submission, uncertain response, deadline finalization and repeated release against the existing backend test host (not available here; the criterion's "test" bullet is unticked). Main-side cases are covered with a faked source only. The candidate is bound from `/auth/me` because the snapshot carries none. Only the demo profile can reach this flow while the real profile stays disabled.
