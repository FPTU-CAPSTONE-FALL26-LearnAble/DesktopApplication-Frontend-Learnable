# One lockdown mode for every build

Accepted 2026-12-03. Amends [ADR 0002](0002-demo-recovery-takes-priority-over-lockdown.md) and [ADR 0010](0010-bound-production-recovery-with-an-independent-lease.md): the `demo` / `student-owned` profile split is removed and the production lease is used everywhere.

Until now only the `demo` profile could arm restrictions. Development builds opted in with `VITE_DEV_SCHEDULE_PROFILE=demo`, and packaged builds always got `student-owned`, which failed closed. A packaged app could not take a real exam. The profile came from the earlier design where the backend signed policies (ADR 0004). Main builds the policy itself (ADR 0006), and the backend has no lockdown concept, so the split protected nothing.

- **One mode.** Every build arms the same restrictions. The policy has no `profile` field. `VITE_DEV_SCHEDULE_PROFILE` and `VITE_DEV_LEASE_MINUTES` are gone.
- **Lease.** Each entry arms one lease that runs to the shift end plus 10 minutes, never under 10 minutes or over 6 hours (`leaseDuration`). Main reads the shift end from the student's schedule list at review (there is no single-schedule read), corrected by the entry status's `serverTime`. If it cannot read it, the lease is the 6-hour ceiling. The backend refuses to start an attempt whose deadline, extra time included, passes the shift end, and caps time extensions there too, so the lease cannot end before the deadline.
- **Emergency exit.** `Ctrl+Alt+Shift+F12` stays in every build. ADR 0009 already accepts that a student can always leave by the exit or by restarting; leaving never submits.
- **Screen capture.** The exam window is excluded from capture again (the temporary demo bypass is reverted).

## Accepted limits

- A student can still end restrictions with the emergency exit or by closing the app, and must restart to re-enter. The lockdown deters and records; it is not a hard barrier (ADR 0009).
- The forbidden and approved application lists are still empty, so the process check flags nothing yet.
- If a shift is extended after entry, the lease keeps the end read at review.
- A full-length lease expiry has not been observed in a packaged build.
