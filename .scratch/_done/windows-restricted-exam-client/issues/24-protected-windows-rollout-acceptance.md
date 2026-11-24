# 24: Verify the protected Windows exam flow

**What to build:** A complete protected exam can be demonstrated on a packaged Windows client against the existing backend in a controlled environment, with the weaker trust model stated.

**Blocked by:** [15](15-packaged-windows-acceptance.md), [16](16-forced-password-change-before-preflight.md), [19](19-backend-signed-submission-receipt.md), [22](22-independent-production-recovery.md); also 21 and 23 once their decisions are made

**Status:** ready-for-human — agent-measurable gates recorded in the [rollout acceptance record](../../../docs/ROLLOUT_ACCEPTANCE.md); the live packaged run is blocked on activation decisions

**Source:** [Backend integration and delivery gates](../spec.md#backend-integration-and-delivery-gates)

- [ ] Verify sign-in, required password change, schedule eligibility, pre-flight, admission, saving, submission, deadline finalization, interruption and recovery on the same attempt against the existing backend.
- [ ] Record packaged Windows checks for keyboard, NVDA, Windows Narrator, low-vision operation, approved resources and independent escape, with actual supported versions and test conditions.
- [ ] Verify isolation from fixture trust, deployment at assigned seats using student-owned devices, and approved production recovery timing.
- [x] Record fresh provider contract results and unresolved blockers, including that the server cannot enforce lockdown, cannot sign evidence, and that staff and audit delivery depend on tickets 21 and 23. Keep production activation gated on the required institutional and deployment decisions.

## Comments

- 2026-11-09. Published after the user approved the backend integration breakdown. This entry records planned work and acceptance criteria.

- 2026-11-13. Revised after the decision that the backend cannot be changed. The backend offers no policy, admission, receipt-signing, status-signing, staff or audit-ingestion endpoints, so signed server evidence is unavailable. Main instead makes the authenticated HTTPS calls itself (see the new ADR) so the renderer cannot supply forged results. This is a weaker guarantee than backend-signed evidence and the ADR must say so.

- 2026-11-13 agent pass. No code changed; this ticket is acceptance only and has no test seam. Measured on Windows 11 build 26200, Electron 36.3.1, backend ae2d064 (details in [ROLLOUT_ACCEPTANCE](../../../docs/ROLLOUT_ACCEPTANCE.md)): `npm run check` 114 files / 1148 tests; sync, boundary fixtures, build and `--dir` package passed; `test:package-trust` passed on the packaged asar; `test:contract` 4 provider tests, 29 files / 375 consumer tests, both drift probes rejected; production-length recovery on real processes (over-ceiling lease refused, hung main 10,144 ms, hung renderer 10,116 ms, repeated release, both with window restrictions) with the sentinel surviving; packaged start smoke with no leftover processes.
  - Blocked: the `student-owned` profile is disabled in every app build (by design), the packaged build bakes the relative `/api/v1` root that main refuses, and no HTTPS backend environment exists. The same-attempt live run, packaged keyboard/NVDA/Narrator/low-vision/resource checks, assigned-seat deployment and approved recovery timing are therefore not performed. Ticket 16 is still open.
  - Only the fourth criterion is ticked (contract results, blockers and the weaker trust model recorded; activation stays gated). The rest need the decisions listed under "Production activation gate" in the record and a human run-through.
