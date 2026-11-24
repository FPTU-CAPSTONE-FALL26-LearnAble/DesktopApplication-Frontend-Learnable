# Display readiness: coverage and acceptance

> **Removed 2026-11-16.** The `single-display` capability, the display observer (`src/main/displays/`) and the `second-display-attached` suspension were deleted from the client. Nothing below is checked or enforced any more; kept for history only.

Detect and suspend only. The client never physically disables outputs and never claims to.

## What is evidenced

| Observation | Verdict | Effect |
| --- | --- | --- |
| Logical displays > 1 | forbidden | blocks entry; suspends `second-display-attached` |
| Windows monitor inventory reports > 1 active output behind one logical display (mirroring) | forbidden | same |
| One logical display and one reported output, source coverage incomplete (current Windows provider) | uncertain (`unknown`) | blocks if `single-display` is required; visible warning if optional (demo policy) |
| Enumeration failed or no display reported | failed (`fail`, not forbidden) | blocks if required; warning if optional; never suspends mid-exam |
| Topology read failed or non-Windows | uncertain | as above |

A physical-topology source may report `complete: true` with one output to pass. The shipped provider (`src/main/displays/windows-topology.ts`) queries `WmiMonitorBasicDisplayParams` for active monitors and always reports `complete: false`, so a single reading is never treated as proof.

## Lifecycle

Pre-flight and entry observe displays; arming re-observes after recovery and window controls are acquired, immediately before admission. While restricted, display added/removed/metrics events plus a 5 s poll re-assess. Only a confirmed forbidden display suspends. A display seen during arming suspends at admission. Removal marks the reason restored but never resumes; staff resume requires restored readiness (re-observed) and a valid signed authorization. The deadline is untouched throughout; emergency exit, watchdog and OS escape stay available.

Evidence recorded: `display.changed` with `logical`, `physical` (counts or `unknown`) and `verdict`; no ids, sizes or names.

## Automated coverage

`src/main/displays/displays.test.ts` drives injected display observations through the real observer, preflight, lockdown and IPC handlers.

## Manual packaged-Windows checklist (not yet performed)

Record results here per Windows build. Until run, all rows are **untested**.

- [ ] Hot-plug a second monitor (HDMI/DisplayPort) before entry: entry blocked.
- [ ] Hot-plug during the exam: answering suspends, answers and deadline kept.
- [ ] Unplug: still suspended; staff resume works only with a valid code.
- [ ] Duplicate/mirror a second display (Win+P Duplicate): detected as forbidden, or recorded as unknown.
- [ ] Dock/undock a laptop with monitors.
- [ ] Wireless display (Miracast) in extend and duplicate: expect duplicate to be **unknown**.
- [ ] Virtual display adapter / remote session: expect unknown or forbidden; record which.
- [ ] Emergency shortcut works while suspended.
- [ ] NVDA/Narrator announce the suspension and recovery text.
