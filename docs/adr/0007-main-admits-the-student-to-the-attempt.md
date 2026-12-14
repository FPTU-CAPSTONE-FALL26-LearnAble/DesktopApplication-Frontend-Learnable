# Main admits the student to the attempt

Accepted 2026-11-13. Extends [ADR 0006](0006-main-reads-existing-backend-and-owns-local-schedule-policy.md) to attempt admission (ticket 18) and supersedes the parts of [ADR 0004](0004-verify-signed-exam-authority-in-main.md) that require backend-signed admission evidence for a real schedule. The fixture exam keeps signed admission.

For a real schedule, Electron main admits the student to the attempt itself:

- **Token.** Main reads the stored sign-in from the token vault directly, as the schedule review does. The renderer never passes a token per call and never sees one.
- **Order.** Entry arms the reversible controls first. Main then reads the entry status and `/auth/me`, requires a state that permits admission, and looks up `GET /me/exam-schedules/{id}/attempt`. Only a definitive 404 allows a single `POST` to the same route (the existing start route, which keeps enforcing room, attendance, seat, camera-policy and timing rules). After any ambiguous result (network failure, timeout, 5xx, unreadable body) main only repeats the read-only lookup. It never starts a second time and never falls back to an ordinary start. Concurrent entries share one in-flight admission.
- **Record.** Main builds the admission record (schedule, enrollment from the entry status, candidate from `/auth/me`, attempt, deadline, server time) together with its own lockdown identity. The renderer asks main to enter and receives the resulting state; `presentAdmission` is refused for a schedule policy.
- **Bound.** The existing 15-second admission bound applies. Anything unconfirmed releases the controls (`admission-unconfirmed-reconcile-required` or `admission-timeout`) and the same attempt is reconciled on the next entry.
- **Snapshots.** `reconcileAttempt` makes main re-read the attempt itself. It accepts only the same schedule, enrollment and attempt; an earlier deadline is refused and a later one is applied as an examiner extension. A restart binds the same attempt to a new lockdown; the deadline and answer journals come from the backend and local storage and are unchanged.
- **Removed.** The backend-signed admission schema, renderer evidence brokering for schedules, the `X-Lockdown-Id` header and the admission contract export. The signed fixture path for earlier demo tickets stays.

## Accepted limits

- The backend cannot refuse attempt, answer or submit requests that bypass the desktop. Nothing server-side ties those requests to an admitted lockdown.
- The lockdown is not attested by the server. Admission is main's own record, not backend-signed evidence; a student controlling the device can tamper with main.
- Connectivity and deadline extensions (ticket 20): main polls the existing attempt read every 10 seconds. A response main itself received is the only service contact; renderer reports can start an interruption notice and never end one. The 30-second window, readiness recheck and independent security suspensions are unchanged. A later deadline is accepted only from an active attempt with time left on the service clock and never shortens; a cancelled attempt releases as an interruption, and a submitted or deadline-finalized one is held for receipt reconciliation. This is an authenticated HTTPS read, not backend-signed evidence: a student controlling the device can tamper with main or its network path.
- The real `student-owned` profile stays disabled: a main-built policy cannot arm restrictions outside the isolated demo profile.
