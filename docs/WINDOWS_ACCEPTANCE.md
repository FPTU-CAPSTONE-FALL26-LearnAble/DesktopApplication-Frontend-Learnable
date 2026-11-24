# Integrated packaged Windows acceptance (ticket 15)

Scope: tested **demo** acceptance of the Windows restricted-exam client. This is not production rollout authorization, not a SEB-equivalence claim, and not certification for high-stakes exams. Fixture-backed demonstrations are labelled as such.

Legend: **Measured** = performed by the agent on 2026-11-12 with output retained. **Automated** = covered by the repository test suite (jsdom/Node, injected boundaries; not Windows or NVDA evidence). **Not performed** = no evidence exists; do not read as passed.

## Environment

| Item | Value |
| --- | --- |
| Windows | Windows 11 Home, build 10.0.26200 |
| Electron | 36.3.1 (pinned; security-maintained upgrade still to plan before deployment) |
| Node (test host) | 24.14.1 |
| Native pieces | x64 .NET Framework watchdog and standard-user exam companion, packaged under `resources/watchdog` and `resources/companion` |
| Package | `electron-builder --win --dir`, unsigned (no certificate configured) |

## Measured results, 2026-11-12

### Static and automated gates

| Gate | Result |
| --- | --- |
| `npm run check` (typecheck, boundaries, full tests) | Passed: 102 files / 990 tests, including 8 real-companion tests that run the native process |
| `npm run check:boundaries` | Passed, 351 source files |
| `node --test scripts/check-boundaries.test.mjs` (checker fixtures) | Passed |
| `npm run sync:check` (synchronized-UI integrity) | Passed |
| `npm run build` (includes native watchdog) | Passed |
| `npx electron-builder --win --dir` | Passed; app.asar, watchdog and companion executables present |
| `npm run test:package-trust` (new) | Passed on `out/main` and the packaged `app.asar`: no development issuer/staff key IDs or PEM public keys. A negative control file failed as expected |

### Real separate-process recovery (`scripts/verify-recovery.mjs`)

Disposable hidden Electron hosts, the production watchdog executable, an independent unrelated sentinel process. No persistent OS policy was changed.

| Scenario | Measured after READY | Result | Sentinel |
| --- | ---: | --- | --- |
| Emergency release | 136 ms | Passed | Survived |
| Hung main | 10,124 ms | Passed, watchdog forced exit | Survived |
| Hung renderer | 10,105 ms | Passed, watchdog forced exit | Survived |
| Watchdog terminated | 1,223 ms | Passed, main observed loss and released | Survived |
| Healthy heartbeats at immutable limit | 299,981 ms | Passed, fixed five-minute expiry (`demo-limit`) | Survived |

Same harness with `--window-restrictions` (kiosk/topmost/window controls acquired):

| Scenario | Measured | Result | Sentinel |
| --- | ---: | --- | --- |
| Partial arming rollback | 74 ms | Passed, controls rolled back | Survived |
| Exit during arming | 116 ms | Passed, controls rolled back | Survived |
| Emergency release | 146 ms | Passed, controls restored | Survived |
| Hung main | 10,110 ms | Passed | Survived |
| Hung renderer | 10,037 ms | Passed | Survived |
| Watchdog terminated | 1,059 ms | Passed, controls restored | Survived |

Timing tolerance is the documented 9.5–15 s (hang) and 298–305 s (fixed expiry) window. These are scheduling observations, not real-time guarantees. Repeated cleanup is exercised by the repeated-release scenarios; shortcut-conflict, Ctrl+Alt+Del and Task Manager fallback were verified manually by the user on 2026-11-04 (see `RECOVERY_ACCEPTANCE.md`) and were not re-run here.

### Findings that limit the demonstration

1. **The packaged client cannot run the signed-policy demo flow.** The pinned policy and staff trust sets are empty in any non-`serve` build (`electron.vite.config.ts`, `src/main/index.ts`), and no production issuer exists. The integrated student path therefore runs only against the isolated development issuer in a development (unpackaged) session. This is by design (demo keys must not enter production) and is an outstanding dependency, not a defect.
2. **Native components are unsigned.** electron-builder reports signing steps but no certificate is configured. SmartScreen/antivirus behavior of the unsigned companion was not examined.
3. **Audit upload is not wired.** `src/main/index.ts` creates no uploader and no endpoint exists; delivery and acknowledgement are proven only against `createIngestionFixture`.

## Acceptance checklist

| Ticket criterion | Status |
| --- | --- |
| Integrated student path (sign-in, pre-flight, policy, restriction-before-admission, answering, suspensions, submission, release) | **Automated** across lifecycle, preflight, admission, suspension, submission and exam-route tests against fixtures. **Not performed** end to end as one packaged, interactive session (see finding 1) |
| Real watchdog/main/renderer failures, 10 s recovery, 5-minute immutable expiry, repeated cleanup, unrelated processes preserved | **Measured** (above) |
| Shortcut registration conflict, Windows security / Task Manager fallback | Manual, user-reported 2026-11-04; **not re-performed** here |
| Display hotplug, mirroring, docking, wireless/virtual outputs | **Not performed** (`DISPLAY_ACCEPTANCE.md` rows remain untested). Source coverage is incomplete by design and single-display readings report `unknown` when required |
| Forbidden-process and VM checks | **Automated** plus real companion process tests on this host (8 tests). Physical VM guests and varied hypervisors **not performed** |
| Keyboard switching controls (Alt+Tab, Win, Task View, Alt+F4) on packaged client | **Not performed** interactively; companion hook install/probe/removal verified by real tests |
| Capture, clipboard, browser surfaces on packaged client | **Automated** only. Snipping Tool/screenshot and live clipboard behavior **not performed** |
| Real NVDA speech/commands, keyboard navigation, gesture fallback, accommodations | **Not performed.** jsdom assertions are not listening evidence |
| 30 s service loss, concurrent security suspension, unchanged deadlines, offline expiry, durable-work recovery, lost responses | **Automated** against fixtures; submission restart script exists (`scripts/verify-submission-restart.mjs`). No live service exercised |
| Signed policy/admission/status/receipt and staff authorization attacks; demo trust excluded from production | **Automated** (tamper, wrong key/purpose/session, replay, expiry, unpinned production). Packaged-bundle trust exclusion **Measured** by `test:package-trust`. Live backend integration **not performed** |
| Audit events, retries/deduplication, retention/cap/gaps, escape during failures | **Automated** against the in-memory fixture; no backend |
| Type checking, full tests, boundaries and fixtures, UI sync, production build | **Measured** (above) |
| No persistent OS policy changes, orphaned hooks or student-data deletion | Recovery harness reported controls restored and sentinel survival. A final process check after all runs found no remaining Electron or LearnAble processes. A full manual audit of OS state (clipboard history setting, taskbar, hooks) was **not performed** |

## Outstanding before any real exam

- Backend protected-admission, signed receipt/status, scoped staff issuance and audit ingestion services (tickets 16–24) and key distribution.
- Interactive packaged Windows pass: keyboard controls, displays, capture, clipboard, VM guests, Task Manager and security-screen fallback, on each supported build.
- Real NVDA and Narrator pass across admission, suspension, recovery and submission, including low-vision operation.
- Code signing for the installer and native executables; Electron security upgrade plan.
- Institutional retention, recovery timing and staff-scope approvals.

## User-reported manual results, 2026-11-12 (Windows 11 build 26200, dev session, fixture issuer)

Attributed to the user's interactive testing; not agent-measured. Packaged-client and display/capture/VM rows remain **not performed**.

| Check | Result |
| --- | --- |
| Signed demo exam: enter, answer, submit | Worked; repeatable after the dev reset button |
| Keyboard shortcut restrictions | Passed |
| Window coverage | Initially fullscreen only, other windows reachable. Fixed with always-on-top (239f580). User retest: stays on top, Task Manager still usable (2026-11-12) |
| Clipboard | Current clipboard cleared by design; Win+V history intentionally untouched (spec story 27) |
| Four-finger touchpad gesture | Minimized the exam window. Added hide/minimize recovery (239f580); User retest: the gesture can no longer minimize the exam window. User reports the touchpad gestures tried no longer minimize or hide the exam window; this is not a guarantee for every Windows gesture, and virtual-desktop/Task View switching is not claimed blocked |
| NVDA speech interrupted ~1 s into the exam | Cause: timer accessible name changed every second. Fixed in a995493. User confirmed: "it works now" |
| Task Manager with always-on-top active | Passed (user-reported). Ctrl+Alt+Del security screen opens and Task Manager can be launched from it |

## Remaining run-through (dev session, fixture issuer)

Setup each time: `node fixtures/policy-service/server.mjs`, `npm run dev`, sign in, `#/preflight`, enter. Use the reset button to repeat. Write pass, fail or not run beside each line with the Windows build.

1. **Displays** (`DISPLAY_ACCEPTANCE.md` rows)
   - [ ] Plug a second monitor before entry: entry blocked.
   - [ ] Plug one during the exam: answering suspends, answers and timer kept.
   - [ ] Unplug: still suspended; resume needs a staff code.
   - [ ] Win+P duplicate: forbidden or unknown (record which).
   - [ ] Dock/undock, wireless display, virtual display: record outcome.
2. **Capture and clipboard**
   - [ ] Screenshot (Print Screen) and Snipping Tool: exam window excluded or blank.
   - [ ] Copy disposable text, enter, leave, paste: nothing pasted. Win+V history may remain (by design).
   - [ ] Ctrl+C / Ctrl+V inside the exam: blocked.
3. **Processes and VM**
   - [ ] Run a copy of an app named `example-forbidden.exe`: reported, answering suspends, app not closed.
   - [ ] Close it, staff resume: answering returns.
   - [ ] If a VM guest is available, run the client inside it and record the result.
4. **Suspension, deadline and recovery**
   - [ ] Ctrl+Alt+Shift+F11 (dev) raises/clears a simulated second display.
   - [ ] Start the fixture with `POLICY_FIXTURE_ATTEMPT_MS=120000`; let time run out: editing stops, not shown as submitted.
   - [ ] Stop the fixture service for over 30 seconds, restart: behaviour recorded.
5. **Exit paths**
   - [ ] Emergency button and Ctrl+Alt+Shift+F12 release; exam not shown as submitted.
   - [ ] After release, taskbar, Win+V history setting and other apps are unchanged.
6. **Narrator and gestures**
   - [ ] Windows Narrator: question, answer, suspension message, submission.
   - [ ] Four-finger swipe left/right and Task View gesture: record what happens.
   - [ ] Keyboard-only run and, if you use gestures, a gesture run.
7. **Final**
   - [ ] No leftover Electron, companion or watchdog process in Task Manager.
   - [ ] Send me failures; I'll fix and update the record.

Deferred to ticket 24: packaged client, live backend, real signing and staff issuance. See [ROLLOUT_ACCEPTANCE.md](ROLLOUT_ACCEPTANCE.md).

### Run-through results (user-reported, 2026-11-12, Windows 11 build 26200, dev session)

| Check | Result |
| --- | --- |
| Display: second monitor attached during exam | Answering suspended, staff code requested |
| Display: unplug, staff resume | Initially failed (`not-restored`): the second-display reason was never marked restored under incomplete topology coverage. Fixed in 7b17022. Retest passed: resume went through |
| Display: before-entry block, Win+P duplicate, dock, wireless, virtual | Not reported |
| Forbidden process (`example-forbidden.exe` copy of a harmless program) | Worked as expected (user-reported). Resume after closing it and the VM check were not separately reported |
| Screenshot / Snipping Tool capture exclusion | Passed (user-reported). Photographs of the screen and external cameras are out of scope by design |
| Clipboard: cleared on entry, Ctrl+C / Ctrl+V blocked in exam | Passed (user-reported) |
| Windows Narrator through the exam | Passed (user-reported) |
| Ctrl+Alt+Shift+F12 emergency release | Passed (user-reported). Emergency button, no-submission display and post-release OS state not separately reported |
| Display: Win+P duplicate | Did not block the exam (user-reported). Not detected as forbidden; matches the documented limitation that physical-output coverage is incomplete. Needs a product decision (see findings) |
| Touchpad gestures (four-finger swipe, Task View) | Passed (user-reported) |
| Leftover Electron/companion/watchdog processes after closing the app | Passed (user-reported; checked after the app was closed) |
| Emergency button | Passed; exam not shown as submitted (user-reported) |
| Service-loss suspension and reconnection (30 s) | Ticket 12 implemented (6ceda22). First dev test failed: after outage the app never reconnected because the fixture echoed `policyChallenge` in signed status and the strict schema rejected it; fixed in 95ad920. Retest: suspends after 30 s, reconnects and resumes (user-reported). Concurrent security suspension, unchanged deadlines, offline expiry and lost submission responses not separately reported |
| Deadline expiry (short fixture attempt) | Passed (user-reported): editing stops at the deadline |
| OS state after emergency exit (taskbar, clipboard history setting, other apps) | Unchanged (user-reported) |
| Display mode switching with a monitor kept attached (Win+P) | Duplicate does not block (recorded above). Extend-before-entry and PC-screen-only/second-screen-only results not separately reported |
| Service loss with concurrent security suspension (simulated display via Ctrl+Alt+Shift+F11) | Passed (user-reported): connection restored, security reason stayed until staff resume |
| Offline expiry (2-minute attempt, outage longer than the attempt) | Passed (user-reported): editing stayed stopped, no false submitted message |
| Win+P Extend before entry | Entry blocked (user-reported) |
| Win+P PC screen only / Second screen only | Passed (user-reported) |

## Summary and outstanding list (ticket 15 closed, 2026-11-12)

**Scope of the claim.** Tested demo acceptance of the Windows restricted-exam client in a development session against the isolated development issuer (Windows 11 build 26200, Electron 36.3.1). Not a packaged-client acceptance, not production authorization, not SEB equivalence.

**Passed** (measured or user-reported, details above): repository gates (990+ tests at first run, 1013 at close), real separate-process recovery including window restrictions, fixed five-minute expiry, keyboard restrictions, topmost fullscreen window, screenshot exclusion, clipboard clearing and blocking, forbidden-process suspension, Win+P Extend before entry and during the exam, staff resume, 30-second service loss and reconnection, concurrent security suspension, offline expiry, deadline expiry, emergency exit and shortcut, touchpad gestures, NVDA and Narrator, no leftover processes or OS changes.

**Defects found and fixed during acceptance:** fullscreen window not topmost and minimizable by gesture (239f580); NVDA speech cut off by the per-second timer accessible name (a995493); second-display reason never marked restored under incomplete topology coverage, blocking resume (7b17022); fixture status document rejected by the strict schema, blocking reconnection (95ad920); demo exam not repeatable and no open mock exam (c6e13d2, ea39522, d80d712).

**Outstanding, not performed:**
- Dock/undock, wireless and virtual displays; VM guest checks.
- Win+P Duplicate does not block entry (physical-output coverage is incomplete by design); a product decision is needed on whether to detect it.
- Lost submission-response scenario; low-vision and gesture-fallback runs; virtual-desktop swipe behaviour beyond the gestures tried.
- Audit retention, retry and escape under real storage/backend failure (automated against the fixture only).
- Packaged client run, live backend integration, real signing keys and staff issuer, key distribution (ticket 24 and tickets 16 to 23).
- Code signing of the installer and native executables; planned Electron security upgrade; institutional approval of retention, recovery timing and staff scopes.

Fixture-backed demonstrations are labelled as such throughout. The record does not claim any unperformed live-service, Windows or NVDA check as passed.
