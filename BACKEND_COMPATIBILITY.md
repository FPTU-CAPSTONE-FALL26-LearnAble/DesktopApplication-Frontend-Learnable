# Desktop/backend compatibility

From the desktop root, run:

```powershell
npm run test:contract
```

Requires installed desktop dependencies, .NET 8, and the sibling `../Backend-LearnAble` checkout with the four desktop provider tests. Set `DOTNET_EXE` to an SDK executable or `LEARNABLE_BACKEND_ROOT` to a different backend checkout if needed. The runner also recognizes the workspace's `.tools/dotnet/dotnet.exe`. It runs on Windows with Node directly, without requiring a shell-specific command chain. A restricted environment must allow the existing .NET test host and secure-storage temporary-file operations.

The command runs all four provider tests in Release against the current backend HTTP test host, exporting into a new disposable directory. Every export must exist before consumers run. Provider failure or a missing export fails the command; there is no cached-fixture fallback. Temporary exports are removed on success or failure. This uses the existing disposable InMemory host, not a live API, deployment, database migration or relational acceptance environment.

The same run supplies all fresh exports to these checks:

| Flow | Evidence |
| --- | --- |
| Login/current user | Auth adapters and sign-in UI: identifier, envelopes, student role, invalid/expired tokens, protected-storage failure |
| Schedule discovery | Provider pagination and authorized schedules; consumer pagination, identity mapping, selection and Unknown metadata |
| Entry | Authoritative attendance/opening/state enums; polling, accessible announcements, automatic entry and protected-admission guard |
| Attempt | Start/read and uncertain-start recovery preserve attempt identity/deadline; complete snapshots and unsupported papers |
| Saves | Durable numeric revisions, accepted/uncertain operations, immutable replay, operation lookup, stale acknowledgments and explicit conflicts |
| Restart/legacy | All ticket 07 answer-journal and persistence tests: empty/stale stores, invalid/unverifiable old records retained without replay, wrong account/attempt, interrupted writes |
| Submission/deadline | All ticket 09 and submission controller/storage/route tests: lost response, final-answer outcomes, existing receipts, terminal rejection, storage retry, unapplied work retained |
| Simulated UI transport | Same auth/schedule/attempt routes, envelopes, statuses, Location header, keys/types and state/outcome enums compared with fresh provider cases; actual desktop adapters/controllers exercise save/restart/submit |
| Regression guards | Secure token storage and accessible player tests; keyboard navigation, visible save/recovery state, and live announcements remain covered |

Finally, two negative probes corrupt only copies of the fresh attempt export: one changes numeric `durationMinutes` to a string; the other changes start routes. Each probe must produce assertion failures in **both** the HTTP consumer and simulated-wire comparison tests. A test-runner startup error or a passing drifted test fails the gate. Expected probe failures are captured in temporary JSON reports; successful detection is printed explicitly. Original provider exports and backend production routes are never modified. A subsequent run against the aligned provider must remain green.

Focused commands remain available: `npm run test:contract:auth`, `:schedules`, `:entry`, and `:attempt`. They also export fresh cases, but the complete gate is required for final supported-flow acceptance. Ordinary `npm test` uses checked-in provider exports for offline regression; those exports alone are not compatibility evidence. To refresh an offline export, set the matching `LEARNABLE_*_CONTRACT_OUTPUT` to its absolute desktop JSON path and execute the corresponding backend provider test. Do not hand-author successful provider cases.

## Simulator boundaries

The MSW simulator supports `?scenario=one|several|none|late|checkedIn|inProgress|startFails`, or `localStorage["learnable.mock.scenario"]`. The development toolbar still simulates lecturer opening; entry polls HTTP. `late` demonstrates the closed new-entry window; `inProgress` demonstrates recovery past that cutoff. Local device readiness remains a controller prerequisite and never becomes a simulated server device approval.

The simulator uses one synthetic student, ten Single questions with UUID identities, and a separately versioned `learnable.mock.http.v2` store for simulated provider attempts/operations across browser reloads. Explicit fixture reset affects that simulated backend only; desktop answer journals and old answer records are preserved. The fixture's ordinary JSON receipt has a synthetic digest; it is neither a cryptographic digest acceptance test nor signed unlock authority. Backend receipt/digest behavior is checked with real provider responses. This simulation does not implement device reporting, WebSockets, gestures, proctoring, issuer signing or native restrictions; their provisional HTTP success handlers were removed.

One active desktop is the supported-use limit. These checks do not prove exclusive-device enforcement, concurrency merging or handover. Existing production signed-admission checks remain required; no unsigned entry path or identity equivalence is introduced. Ordinary receipts establish server attempt outcomes only and cannot release native restrictions.

## Required final verification

Run from the desktop root:

```powershell
npm run typecheck
npm test -- --reporter=dot
npm run check:boundaries
node --test scripts/check-boundaries.test.mjs
npm run sync:check
npm run build
npm run test:contract
```

Run from the backend root:

```powershell
dotnet build LearnAble.BE.sln -c Release
dotnet test tests/LearnAble.Tests/LearnAble.Tests.csproj -c Release
```

Record actual counts, failures and skips. PostgreSQL-dependent tests may skip without an explicitly disposable database; do not point them at a live database. Neither the test host nor independent green suites establish packaged Electron, NVDA, physical devices, native control acceptance, production signing/key distribution or protected production admission.

## Verification record — 2026-11-08

The first fresh gate detected the current backend's additional `invigilationSlotId` schedule field, which the previous checked-in export omitted. The simulator was aligned and the offline schedule export regenerated by the unchanged provider test. Backend production code and test code were unchanged for ticket 10.

Backend revision: `2d017f93972c0648f2dd95d9ce02c347d419f859`. Release solution build passed; full suite: **501 passed, 30 skipped** (PostgreSQL-dependent checks). No live migrations or deployment were performed. Initial sandboxed provider execution failed; the same HTTP-host checks succeeded outside the sandbox.

Final desktop `npm test -- --reporter=dot`: **81 files / 690 tests passed**. Final `npm run test:contract`: **4 current backend provider tests passed**, then **28 desktop files / 295 tests passed**, followed by successful response and route drift detection in both consumer and simulator assertions. This includes all ticket 07 and 09 regression files. `npm run typecheck`, `npm run check:boundaries` (304 source files), `node --test scripts/check-boundaries.test.mjs` (9 tests), `npm run sync:check`, and `npm run build` (including the Windows native watchdog) passed. Existing jsdom canvas/media warnings remain; automated accessibility checks do not establish NVDA or physical-device acceptance.

### Standards review

Independent code-review skill review and follow-up: **0 material findings**. Process/package ownership, secure storage, synchronized UI and authority boundaries remain intact.

### Spec review

Independent review found an early-submission simulator countdown mismatch. A failing provider-backed assertion reproduced it; the simulator now returns zero remaining seconds for terminal attempts. Follow-up review: **0 remaining findings**. Backend role/ownership tests remain green; desktop account/attempt isolation and retained-work tests pass. Production/native dependencies remain separate as described above.

Detailed run logs are retained locally under the ignored `.scratch/desktop-backend-contract-alignment/` directory: `gate-contract.log`, `gate-desktop-tests.log`, `gate-backend-build.log`, `gate-backend-tests.log`, and `gate-build.log`. User changes to `.env.example`, `.gitignore` and `GLOSSARY.md` are excluded from this implementation.
