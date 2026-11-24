# 11: Ordinary app-switching restrictions with accessibility

**What to build:** Ordinary app switching is restricted during the exam using tested native controls, while approved NVDA commands, keyboard navigation and demo recovery still work.

**Blocked by:** 09: Forbidden-application readiness and monitoring.

**Status:** ready-for-agent

**Source:** [Accepted feature spec](../spec.md). Read its accepted decisions, glossary and linked ADRs before implementation. Preserve the confirmed public-behavior testing approach and safe-demo security boundary.

- [x] Use the existing native companion to apply and release tested ordinary shortcut controls only during an active lease, with app-delivered input filtering where appropriate.
- [x] Verify readiness and ongoing hook health; accelerator registration alone is not a general keyboard filter. Failed required control coverage prevents entry or suspends an admitted attempt.
- [ ] Preserve approved NVDA modifiers/commands, normal exam keyboard navigation and gesture fallback; do not disable assistive/security tools.
- [ ] Preserve the verified Ctrl+Alt+Shift+F12 escape path and Windows security/Task Manager recovery. Do not install enterprise keyboard filtering or claim ordinary hooks can intercept every secure-system sequence.
- [x] Keep native callbacks responsive; loss of main, watchdog, companion or lease cannot leave an orphaned app-owned hook. Cleanup is repeatable and scoped to owned controls.
- [x] Emit blocked only when suppression is confirmed; report other observed events honestly without raw keystroke logging.
- [ ] Test capability failures and lifecycle outcomes at the public boundary. On actual Windows verify Alt+Tab, Windows key, Task View, Alt+F4, shortcut conflicts, NVDA commands, renderer/main hangs, hook teardown and independent OS escape before marking the slice accepted.

## Comments

- 2026-11-04: Published after the user approved the 15-ticket breakdown and blocking edges. Ready-for-agent denotes triage readiness; start only after the listed blockers are complete. No implementation or runtime acceptance is implied by this publication.
- 2026-11-12: Implemented in the companion (`WH_KEYBOARD_LL` on its own pump thread, F24 self-test, 5 s dead-man, lease/EOF exit) and main (`src/main/input`, coordinator `input` port, `required-input-control-failed` suspension). Automated coverage: public-boundary lifecycle tests, companion protocol tests, and real-helper lifecycle tests (self-test, health, pipe-close and dead-man teardown, lease). NVDA/escape-path items are met by design (injected input and Ctrl+Shift+Esc, F12 combos are never suppressed) but are **not yet verified on a real keyboard**. The final item remains open: physical Alt+Tab, Windows key, Task View, Alt+F4, shortcut conflicts, NVDA/Narrator commands, renderer/main hangs with the watchdog, and independent OS escape still need the manual Windows acceptance run. Do not mark this slice accepted before that.
