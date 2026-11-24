# Restriction-free demo recovery acceptance

Implementation for `.scratch/windows-restricted-exam-client/issues/01-safe-demo-recovery-harness.md`.

## Safety boundary

This harness applies no kiosk, topmost, input-hook, clipboard, shell or persistent OS changes. Automatic kiosk startup and legacy renderer-driven close protection are disabled, including `--kiosk`. The emergency panel stays outside routing. One application launch permits one immutable demo lease; start retries return the same state and cannot renew it. Emergency exit never creates a submission receipt or waits for saving, credentials, network or audit persistence. Unsaved in-memory work can be lost during forced recovery.

The x64 .NET Framework executable is packaged independently of Electron under `resources/watchdog/LearnAble.DemoWatchdog.exe`. It uses private inherited pipes, a per-launch 256-bit secret and bounded messages. Before READY it retains main/renderer process handles and verifies kernel parentage, executable identity, creation ordering and process liveness. Only these retained handles may be terminated; there is no web-accessible process target or command interface. No native companion controls exist in this ticket.

Coordinator and watchdog use one absolute Windows uptime deadline. The watchdog also caps its own lifetime at 300 seconds, polls every 100 ms, and recovers after 10 seconds without a fresh renderer round trip. Readiness, routes and heartbeats cannot modify its deadline. Healthy main releases slightly before the independent deadline. A changed renderer process causes release rather than silently replacing the verified process handle.

The coordinator retains at most 128 redacted observations for later audit integration. Events include sequence, session, UTC, monotonic elapsed time, source, lifecycle phase and an allowlisted reason. They contain no keystrokes, clipboard contents, credentials or answer text. This in-memory output is not durable audit persistence.

## Automated checks

Run `npm run test:recovery` on Windows. It compiles the watchdog, launches disposable hidden Electron sessions, deliberately hangs main/renderer, terminates the test's own watchdog, and keeps an independent sentinel alive. The fixed-limit scenario continues healthy renderer round trips for a real five minutes. Output and timings are saved in ignored `out/recovery-acceptance/results.json`.

The acceptance host uses the production watchdog adapter and executable. Public IPC tests separately exercise production handlers and the coordinator through start/state/exit, including foreign sender/frame/document denial, payload validation, stale sessions and route retries. Renderer tests exercise warning visibility and emergency exit. A host callback reporting watchdog failure is not itself proof of production coordinator state; the bridge/coordinator integration tests supply that proof.

Timing tolerance: hung-main/renderer tests accept 9.5–15 seconds after READY; fixed expiry accepts 298–305 seconds, allowing uptime quantization and Windows scheduling. Quick release/failure scenarios must finish within 10 seconds. These are scheduling targets, not hard real-time guarantees during OS stalls.

## Results recorded 2026-11-04

Windows 11 build 26200 (`10.0.26200`), Electron 36.3.1, x64 .NET Framework watchdog. Final separate-process run after review fixes:

| Scenario | Measured after READY | Result | Unrelated sentinel |
| --- | ---: | --- | --- |
| Repeated emergency release | 86 ms | Passed | Survived |
| Hung main | 10,103 ms | Passed, watchdog forced exit | Survived |
| Hung renderer | 10,069 ms | Passed, watchdog forced exit | Survived |
| Watchdog terminated | 2,177 ms | Passed, healthy main observed failure | Survived |
| Healthy heartbeats at immutable limit | 300,003 ms | Passed, watchdog fixed expiry | Survived |

`npm run typecheck`, production build, source-boundary checks, all nine boundary-checker fixtures, synchronized-UI integrity, and the final full suite (58 files, 404 tests) passed. The suite needed an unsandboxed rerun because Windows sandboxed token-vault temporary-file writes failed; all token tests and the full suite passed outside the filesystem sandbox. Existing jsdom canvas warnings do not fail the suite.

`npx electron-builder --win --dir` passed. Confirmed the packaged application and separate `release/win-unpacked/resources/watchdog/LearnAble.DemoWatchdog.exe` exist. This checks package construction, not interactive packaged-client acceptance. Both standards and spec reviews have zero outstanding code findings after fixes.

## Manual gate before restrictions

**Passed — user-reported manual acceptance, 2026-11-04.** The user confirmed in this chat that all checks below passed in the application. These results are attributed to the user's interactive testing, not to agent automation.

- [x] Packaged client warnings and visible emergency control while offline; no submission receipt.
- [x] Ctrl+Alt+Shift+F12 conflict prevents activation; after releasing the conflict and restarting, the shortcut releases the demo.
- [x] Ctrl+Alt+Del opens Windows security and Task Manager remains usable.
- [x] With main and watchdog unavailable, Task Manager ends only the owned client's processes; unrelated applications and Windows remain usable.
- [x] NVDA announces recovery status and controls remain keyboard accessible.

Operator: user. Evidence: "ive tested app these tests manually. all passed" in this chat on 2026-11-04. The manual test's Windows build and packaged executable version were not separately supplied; the automated baseline above remains Windows 11 build 26200 / Electron 36.3.1.

The recovery acceptance gate for ticket 01 is satisfied by the recorded automated results and this manual acceptance. This does not enable or certify future restrictions: kiosk, legacy close blocking and native hooks remain disabled until implemented and validated in their own tickets.
