# No staff authorization without backend support

Accepted 2026-11-13. Resolves ticket 21 by descoping. Supersedes the staff exit and resume parts of [ADR 0004](0004-verify-signed-exam-authority-in-main.md) for anything but the isolated demo.

The backend cannot issue staff authorizations and cannot be changed. Three approaches were considered: descope to the emergency exit plus restart-and-reconcile, an out-of-band staff code verified in main against a per-session secret, or deferral. We descope.

- **Production build.** No staff trust keys are pinned, so no staff document verifies. Main publishes no staff challenge, the student UI offers no staff code entry, and `requestResume` / `requestStaffExit` fail closed with `invalid-authorization`. The signature-verified staff path remains for the demo and development builds, which pin fixture keys.
- **Student recovery.** A security suspension (extra display, forbidden process, failed control) is cleared by the student fixing the problem and using the emergency exit or restarting the app. Release only ends restrictions. The saved answers, the original deadline and the attempt are untouched. Editing resumes only after the app re-reads the same attempt from the exam service and re-admits through main (ADR 0007).
- **No out-of-band code.** A per-session secret held by the student's own device would let a student who controls main forge their own release, and would need a secret-distribution channel the backend does not provide. We do not ship that and do not present it as staff authorization.

## Accepted limits

- Staff have no remote way to hold a student in a suspended state. A student can always release by emergency exit or restart, so a security suspension is a deterrent and an audit signal, not a gate. The backend still does not know a lockdown existed.
- The deadline is unaffected by suspension, release or restart; expiry is decided by the backend.
- Revisit if the backend gains an authorization endpoint (deferral option c), at which point staff authorization can be re-enabled by pinning production staff keys.
