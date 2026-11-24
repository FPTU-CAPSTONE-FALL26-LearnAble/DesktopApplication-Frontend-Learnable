# Protected Windows rollout acceptance (ticket 24)

Scope: what can be demonstrated today of the protected exam flow on a packaged Windows client against the existing backend, and what still blocks it. This record is **not** production rollout authorization, not a SEB-equivalence claim and not certification for high-stakes exams. The demo acceptance it builds on is in [WINDOWS_ACCEPTANCE.md](WINDOWS_ACCEPTANCE.md) (ticket 15).

Legend: **Measured** = performed by the agent on 2026-11-13 with output retained under the ignored `.scratch/windows-restricted-exam-client/logs-24/`. **Automated** = covered by the repository test suite (jsdom/Node, injected boundaries; not Windows, NVDA or live-service evidence). **User-reported** = attributed to the user's interactive testing. **Not performed** = no evidence exists; do not read as passed. **Blocked** = cannot be performed in any current build (see findings).

## Trust model (weaker than the spec's original design)

The backend cannot be changed. It has no policy, admission, receipt-signing, status-signing, staff or audit-ingestion endpoints ([ADR 0006](adr/0006-main-reads-existing-backend-and-owns-local-schedule-policy.md) to [ADR 0011](adr/0011-keep-lockdown-audit-local-without-backend-ingestion.md)). As a result:

- **The server cannot enforce lockdown.** Any client holding a valid student sign-in can call the existing attempt, answer and submit routes. The server does not know whether a lockdown is active, was suspended or was released.
- **The server cannot sign evidence.** Policy, admission, status and the submission receipt are read by Electron main over authenticated HTTPS. Their authority is the channel, not a signature. A student who controls the Windows device can tamper with main or its network path, and the desktop cannot prove to a third party what the backend approved.
- **No staff authorization.** Staff exit and resume are descoped from production (ticket 21, [ADR 0009](adr/0009-no-staff-authorization-without-backend-support.md)). A student can always release through the emergency exit or a restart; a security suspension is a deterrent, not a gate.
- **No audit delivery.** Lockdown audit stays on the device (ticket 23, [ADR 0011](adr/0011-keep-lockdown-audit-local-without-backend-ingestion.md)). Lecturers and staff see no lockdown events, gaps or upload status.

The lockdown is therefore an honest-student deterrent and accessibility-preserving exam shell, not an integrity guarantee.

## Environment

| Item | Value |
| --- | --- |
| Windows | Windows 11 Home, build 10.0.26200 |
| Electron | 36.3.1 (pinned; security upgrade still to plan) |
| Node (test host) | 24.14.1 |
| .NET SDK (provider tests) | 8.0.427 |
| Desktop | `feat/windows-restricted-exam-client` at 39d7d1e, plus uncommitted user changes in the working tree (`fixtures/policy-service/server.mjs`, root docs moved under `docs/`) |
| Backend | `../Backend-LearnAble` at ae2d064 (2026-11-13), clean working tree, disposable InMemory HTTP test host only |
| Package | `electron-builder --win --dir`, unsigned (no certificate configured) |

## Measured results, 2026-11-13

### Repository gates

| Gate | Result |
| --- | --- |
| `npm run check` (typecheck, boundaries, full tests) | Passed: 114 files / 1148 tests; boundaries 369 source files |
| `node --test scripts/check-boundaries.test.mjs` | Passed, 9 / 9 |
| `npm run sync:check` | Passed |
| `npm run build` (includes native watchdog) | Passed |
| `npx electron-builder --win --dir` | Passed; `LearnAble.exe`, `resources/app.asar`, `resources/watchdog/LearnAble.DemoWatchdog.exe`, `resources/companion/LearnAble.ExamCompanion.exe` present |
| `npm run test:package-trust` | Passed on `out/main` and the packaged `app.asar`: no development issuer or staff key material |
| Packaged start smoke | `LearnAble.exe` started and stayed running for 8 s with its own child processes, then was stopped; no Electron or LearnAble process remained. Not an interactive run |

### Fresh provider contract results

`npm run test:contract` against backend ae2d064 with fresh exports (no cached fixtures):

| Step | Result |
| --- | --- |
| Backend provider tests (auth, schedules, entry, attempt) | 4 passed, 0 failed, 0 skipped |
| Desktop consumers on the fresh exports | 29 files / 375 tests passed |
| Drift probe: attempt response type change | Rejected by both HTTP consumer and simulated-wire checks |
| Drift probe: attempt route change | Rejected by both HTTP consumer and simulated-wire checks |

This is the disposable backend test host. No live API, deployment, database migration or relational environment was exercised. Known jsdom canvas warnings do not fail the run.

### Production recovery, real separate processes (`scripts/verify-recovery.mjs`)

Disposable hidden Electron hosts, the production watchdog executable and a 15-minute production-length lease; an independent sentinel process.

| Scenario | Measured after READY | Result | Sentinel |
| --- | ---: | --- | --- |
| Over-ceiling lease (6 h + 1 ms) | 187 ms | Passed, watchdog refused it | Survived |
| Hung main | 10,144 ms | Passed, watchdog forced exit | Survived |
| Hung renderer | 10,116 ms | Passed, watchdog forced exit | Survived |
| Repeated release | 117 ms | Passed | Survived |
| Hung main, window restrictions active | 10,008 ms | Passed, controls restored | Survived |
| Repeated release, window restrictions active | 254 ms | Passed, controls restored | Survived |

A full-length production lease expiry (up to 6 h) was not run.

## Findings that block the live protected flow

1. **The production profile is disabled in every application build.** `src/main/index.ts` leaves `scheduleProfile` unset, so a real schedule gets the `student-owned` policy and entry ends with `entry-failed` before admission (`schedule-admission.test.ts`, "keeps the student-owned profile disabled"). Only the test bridge uses the demo profile. This is the intended gate, so the integrated flow (pre-flight → admission → saving → submission → release) against the backend cannot run in the packaged client, or in a development session, until the activation decisions below are made.
2. **The packaged build has no usable API root.** The build reads `VITE_API_BASE_URL` from `.env.local`, which is the relative `/api/v1` used with the simulator. A packaged main accepts only an absolute `https:` root (`api-root.ts`) and fails with `config`, now also reported at startup (a development build may additionally use `http:` for hosts in `VITE_DEV_HTTP_API_HOSTS`); the renderer would resolve `/api/v1` against `file://`. An acceptance build needs an absolute HTTPS backend URL whose certificate Windows trusts.
3. **No HTTPS backend environment is identified.** Only the InMemory test host was available. A controlled environment (deployed or local with a trusted certificate, disposable data, a student account in each password state, an open schedule) is still needed.
4. **Ticket 16 is not closed.** Sign-in blocking and the `PASSWORD_CHANGE_REQUIRED` handling exist (7a85713, 735039a) and pass the fresh auth contract, but the ticket's handoff to a password-change flow and its re-sign-in check are unverified and its status is unchanged.
5. **Binaries are unsigned.** SmartScreen and antivirus behaviour of the unsigned installer, watchdog and companion was not examined.

## Acceptance checklist

| Ticket criterion | Status |
| --- | --- |
| Sign-in, required password change, schedule eligibility on the same account | **Automated** and fresh **contract**-checked. Live backend **not performed** |
| Pre-flight, admission, saving, submission, deadline finalization, interruption and recovery on one attempt against the backend | **Blocked** (findings 1–3). Each step is **automated** against fakes (tickets 17–20, 22) and the provider contract covers the attempt, save, replay and receipt wire formats |
| Packaged keyboard, NVDA, Narrator, low-vision, approved resources and independent escape, with versions and conditions | **Not performed** on the packaged client. Dev-session NVDA, Narrator and keyboard passes are **user-reported** in ticket 15 (Windows 11 build 26200, NVDA version not recorded). Low-vision and approved-resource runs were never performed. Packaged escape (emergency exit, Ctrl+Alt+Del, Task Manager) **not performed**; only the watchdog release path was **measured**, in disposable hosts rather than the packaged client |
| Isolation from fixture trust | **Measured** (`test:package-trust`, packaged asar) |
| Deployment at assigned seats using student-owned devices | **Not performed.** Needs institutional deployment decisions |
| Approved production recovery timing | **Not approved** by the institution. For reference, the over-ceiling refusal and the 10 s hang release were measured under a 15-minute lease; no production lease was run to expiry |
| Fresh provider contract results | **Measured** (above) |
| Unresolved blockers recorded, including the weaker trust model | Recorded above and below |
| Production activation stays gated | **Confirmed**: profile disabled in code with a covering test; no change made |

## Production activation gate

Do not enable the `student-owned` profile until all of these are decided and recorded:

- Institutional acceptance of the weaker trust model above, including no server-side lockdown enforcement, no signed evidence, no staff hold and no reviewer-visible audit.
- Approved production recovery timing (window end + 10 min, 10 min to 6 h) and passing the schedule window end to the lease (currently the 6 h ceiling is used).
- Deployment model for assigned seats on student-owned devices: install channel, supported Windows builds, supported NVDA and Narrator versions, and institution-supplied forbidden-application, navigation and assistive-tool lists.
- Code-signing certificate for the installer and native executables; Electron security upgrade plan.
- Ticket 16 password-change handoff verified.
- A controlled HTTPS backend environment for the live run.

## Run-through once activation is approved (packaged client, controlled backend)

Build with an absolute HTTPS `VITE_API_BASE_URL` and an acceptance-only profile switch (not yet implemented; needs a decision). For each line write pass, fail or not run, with the Windows build, NVDA version and input method.

1. **Accounts.** Sign in with a normal account; sign in with a `mustChangePassword` account: blocked with the accessible explanation, change the password outside the app, sign in again, schedules load.
2. **Eligibility.** Before the room opens, entry is refused; after opening, pre-flight passes.
3. **Admission.** Enter: restrictions arm before the attempt is fetched; the attempt ID matches the backend.
4. **Saving.** Answer several questions, disconnect the network briefly: answering suspends after 30 s, reconnects, saved revisions match the backend.
5. **Interruption.** Emergency exit mid-exam, restart, sign in: the same attempt and deadline reopen, saved answers kept, editing only after main re-reads the attempt.
6. **Submission.** Submit: release only after main reads the persisted receipt; repeat with the response dropped (lost response) and confirm a single finalization.
7. **Deadline.** A short schedule left to expire: backend finalizes with reason `Deadline`, the client accepts it as the outcome.
8. **Accessibility.** Repeat 3–6 keyboard-only, with NVDA, with Narrator, and at 200 % scaling with high contrast; confirm approved resources (fonts, media, gesture models) load under the navigation policy.
9. **Escape.** Ctrl+Alt+Del and Task Manager remain usable; no leftover Electron, companion or watchdog process; taskbar and clipboard-history setting unchanged.
10. **Seats.** Install on an assigned-seat student device through the planned channel and repeat 3 and 6.
