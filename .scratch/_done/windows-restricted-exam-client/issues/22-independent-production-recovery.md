# 22: Recover safely when a protected session fails

**What to build:** A student can regain Windows controls during a failure and later reconcile the same attempt and durable work.

**Blocked by:** [18](18-protected-admission-and-attempt-binding.md)

**Status:** ready-for-agent

**Source:** [Backend integration and delivery gates](../spec.md#backend-integration-and-delivery-gates)

- [x] Confirm bounded production recovery controls and timing. Keep the five-minute demo lease scoped to demos and exercise production behavior only in a disposable test session.
- [x] Prove independent release when main or renderer hangs, the service is unavailable, or no receipt is available. Preserve Windows recovery paths and unrelated processes. Staff authorization is not a prerequisite (see ticket 21).
- [x] Record the interruption when possible, restore owned controls and preserve durable work. Explain that forced termination can lose in-memory edits.
- [x] Verify restart re-reads the same attempt through main before editing and that repeated cleanup is safe. Record observed timing and OS behavior.

## Comments

- 2026-11-09. Published after the user approved the backend integration breakdown. This entry records planned work and acceptance criteria.

- 2026-11-13. Revised after the decision that the backend cannot be changed. The backend offers no policy, admission, receipt-signing, status-signing, staff or audit-ingestion endpoints, so signed server evidence is unavailable. Main instead makes the authenticated HTTPS calls itself (see the new ADR) so the renderer cannot supply forged results. This is a weaker guarantee than backend-signed evidence and the ADR must say so.

- 2026-11-13 implementation. Lease policy (`demo-recovery/lease.ts`, ADR 0010): demo 5 min; production = schedule window end + 10 min, within 10 min..6 h. The recovery coordinator takes a bounded `leaseMs` and reports `lease-limit`; the native watchdog accepts an optional lease on `ARM` and refuses values outside 5 min..6 h. Tests: `lease.test.ts`, `demo.test.ts`, `production-recovery.test.ts` (watchdog loss and lease expiry with the service unreachable and no receipt, repeated and mixed cleanup, editing closed until main re-reads the same attempt, interruption record). Real-process run on Windows 11 build 26200 (disposable host, sentinel survived every case): production-length lease refused above ceiling 146 ms; hung main 10,066 ms; hung renderer 10,081 ms; repeated release 140 ms; demo hung main 10,115 ms. NOT done: a full-length production lease expiry (up to 6 h) was not run; the window end is not yet passed to the lease (6 h ceiling used); the production profile stays disabled; no packaged, NVDA or Task Manager re-check for the production lease.
