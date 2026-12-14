# Bound production recovery with an independent lease

> **Amended 2026-12-03** by [ADR 0015](0015-one-lockdown-mode-for-every-build.md): the profile split is gone, every build uses this lease, and the window end is now supplied.

Accepted 2026-11-13. Resolves ticket 22. Extends [ADR 0002](0002-demo-recovery-takes-priority-over-lockdown.md) from the demo to a production session without enabling the production profile.

- **Lease.** Every restricted session has one immutable absolute lease enforced by the independent watchdog. The demo lease stays five minutes. A production lease runs to the end of the schedule window plus 10 minutes, never under 10 minutes and never over 6 hours; with no known window end it is the 6-hour ceiling (`leaseDuration`). The watchdog takes the lease length in its `ARM` message and refuses anything below five minutes or above the compiled 6-hour ceiling. Heartbeats, routes and repeated entry cannot extend it.
- **Hang detection.** Ten seconds without a fresh main-and-renderer round trip, unchanged from the demo. A hung main or renderer is ended by the watchdog without its cooperation.
- **Independence from the service.** Release (hang, lease expiry, watchdog loss, emergency exit) needs no network, receipt, staff authorization (ADR 0009) or audit upload. It only ends restrictions: it never produces a receipt and never establishes submission.
- **Interruption record.** Main records `recovery.released` with the reason when it can; a forced termination can prevent the record. Forced termination can also lose edits that were only in memory. Durable work (the answer journals) is kept.
- **Restart.** After any release editing stays closed until main has re-read the same attempt from the exam service and re-admitted through it (ADR 0007). If the service cannot confirm the attempt, editing stays closed.
- **Cleanup.** Release is idempotent; the first recorded reason stands.

## Accepted limits

- The lease is a safety bound, not an exam-time rule: the backend still decides the deadline and outcome. A student controlling the device can end the lease early by closing the client.
- The window end is not yet supplied to the lease; until it is, a production session uses the 6-hour ceiling.
- The real `student-owned` profile stays disabled; production-length leases are exercised only by the disposable acceptance host (`npm run test:recovery`, modes `production-*`).
- A full-length production lease expiry (up to 6 hours) has not been observed; the native ceiling check and the 10-second hang path are.
