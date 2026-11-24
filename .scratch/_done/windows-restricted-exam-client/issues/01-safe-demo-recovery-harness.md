# 01: Safe demo recovery harness

**What to build:** A presenter can start a clearly labeled restriction-free demo session, inspect its recovery status, leave immediately, and recover when the application freezes. This is the safety foundation; do not enable real kiosk restrictions or native input hooks in this ticket.

**Blocked by:** None (can start immediately).

**Status:** ready-for-agent

**Source:** [Accepted feature spec](../spec.md). Read its accepted decisions, glossary and linked ADRs before implementation. Preserve the confirmed public-behavior testing approach and safe-demo security boundary.

- [x] Expose demo start, state and emergency exit through the narrow typed desktop bridge into a main-owned lifecycle; keep raw IPC and system APIs inaccessible to renderer content.
- [x] Show the visible emergency control, five-minute cap and unsaved-edit risk before starting. Verify Ctrl+Alt+Shift+F12 registration before arming; failed registration prevents activation.
- [x] Launch an independently packaged watchdog before starting the session, with an immutable five-minute absolute lease and ten-second unhealthy-main timeout. Include renderer responsiveness in health and prevent retries, routes or heartbeats extending the lease.
- [x] Use bounded authenticated local communication and verified owned-process handles. Main failure cannot strand companion-owned controls; healthy main releases when watchdog failure is observed.
- [x] Emergency release works without internet, passwords, successful saves or audit upload; cleanup is idempotent and can terminate only verified owned client processes.
- [x] Leave Windows security and Task Manager usable; make no persistent shell/OS changes. Recovery does not produce a submission receipt.
- [x] Publish bounded lifecycle/recovery observations through the coordinator for later audit persistence, with no keystrokes, clipboard contents, credentials or answer text.
- [x] Prove public start/state/exit behavior automatically and verify separate-process hung-main, hung-renderer, watchdog-failure, fixed-limit and OS-fallback scenarios on Windows. Record timing tolerance and survival of unrelated processes before any restriction ticket proceeds.

## Comments

- 2026-11-04 acceptance: the user confirmed in this chat that all checks under `RECOVERY_ACCEPTANCE.md` → "Manual gate before restrictions" passed. Recorded as user-reported manual evidence, including packaged-client emergency exit, shortcut conflict/recovery, Windows security/Task Manager fallback and NVDA/keyboard access. Together with the existing automated results, this completes ticket 01's recovery acceptance gate. No restrictions were enabled by recording acceptance. The manual environment's build/version were not separately supplied.

- 2026-11-04 implementation: typed demo bridge, main coordinator, route-independent recovery panel and independently packaged Windows watchdog implemented. Full suite 404 tests passed; typecheck/build/boundaries/UI integrity and unpacked Windows packaging passed. Separate-process recovery: hung main 10.103 s, hung renderer 10.069 s, watchdog failure 2.177 s, fixed expiry 300.003 s; unrelated sentinel survived every scenario. Standards/spec review findings resolved. See `RECOVERY_ACCEPTANCE.md` at repository root for evidence and reproduction. Final acceptance remains open: interactive packaged-client shortcut conflict, Ctrl+Alt+Del/Task Manager fallback and NVDA checks are not yet verified. Kiosk, legacy close blocking and native hooks remain disabled; no restriction ticket should proceed before that gate passes.

- 2026-11-04: Published after the user approved the 15-ticket breakdown and blocking edges. Ready-for-agent denotes triage readiness; start only after the listed blockers are complete. No implementation or runtime acceptance is implied by this publication.

