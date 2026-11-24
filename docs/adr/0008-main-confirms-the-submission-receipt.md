# Main confirms the submission receipt

Accepted 2026-11-13. Extends [ADR 0007](0007-main-admits-the-student-to-the-attempt.md) to release (ticket 19) and supersedes the parts of [ADR 0004](0004-verify-signed-exam-authority-in-main.md) that require a backend-signed submission receipt for a real schedule. The fixture exam keeps signed receipts.

For a main-built (schedule) admission, Electron main decides when the student may leave lockdown:

- **Fetch.** The renderer calls `confirmSubmission` with only its lockdown id. Main reads the attempt itself with the stored sign-in (`GET /me/exam-schedules/{id}/attempt`, read-only, plus `/auth/me`) and takes the persisted receipt from that response. The renderer submits, saves and recovers through the existing autosave queue, durable intent and replay; main never submits and never touches the answer journal.
- **Check.** Release requires a finished attempt (`Submitted` with a receipt) for the admitted schedule, enrollment, candidate and attempt, a receipt for that attempt, a deadline no earlier than the admitted one (an examiner extension is allowed), and consistent times (a student receipt not after the deadline; a backend deadline finalization exactly at it). An unfinished attempt, another attempt, schedule, enrollment or candidate, or a different receipt than the one already accepted is refused and the lockdown stays.
- **Relayed data.** `presentSubmission` is refused for a schedule admission, and the confirm request has no field for a receipt, so nothing the renderer relays can release or influence the outcome.
- **Recovery.** After a lost response or a restart the renderer asks again and main re-reads; a backend deadline finalization is accepted the same way as an ordinary receipt. A read in flight is cancelled by release and cannot change a release that already happened. Repeated or concurrent requests share one read and one release.
- **Outcomes.** A confirmed receipt releases with `verified-submission`; a local deadline expiry only suspends (`deadline-expired`) and a forced exit releases with `emergency-exit`. Neither is a submission claim.

## Accepted limits

- **The receipt is unsigned.** The backend does not sign receipts. Its authority is the authenticated HTTPS channel, not a signature: it stops a compromised renderer from forging a release, but a student who controls the device (main or its network path) can still tamper with it, and the desktop cannot prove the receipt to a third party.
- Release only ends the restrictions; the backend remains the sole authority for the attempt's outcome and does not know a lockdown existed.
- Connectivity supervision waits for ticket 20.
