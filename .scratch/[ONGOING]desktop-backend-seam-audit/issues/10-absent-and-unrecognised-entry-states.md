# 10: Absent and unrecognised entry states

**What to build:** A student the lecturer has marked absent hears why they cannot enter and whom to contact, and moves on automatically if the lecturer reverses it. An entry state the desktop does not recognise is handled the same safe way instead of showing a broken screen.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

**Source:** [Entry status](../spec.md#entry-status)

- [x] `Absent` is part of the entry-status contract and domain type. It permits neither review nor admission.
- [x] The exam window shows a blocked screen that speaks the exam service's announcement and tells the student to contact the invigilator.
- [x] The blocked screen keeps polling entry status. When the state changes to one that permits waiting or starting, the student moves on without restarting or signing in again.
- [x] An entry state the desktop does not recognise is treated as blocked and polling, with the exam service's announcement. The two permission flags from the exam service remain the only gate for waiting and starting.
- [x] In main, both cases map to the existing ineligible refusal for review and admission; neither is reported as unavailable.
- [x] The announcement is made once per state change, not on every poll.
- [x] The backend entry provider test exports an absent case and a reversal back to checked-in; the simulator gains a matching scenario.
- [x] Tests cover the absent screen, its announcement, continued polling, automatic progress after reversal, and the unknown-state fallback, in the exam window and through main's fetch port.
- [x] `npm run check` and `npm run test:contract` pass.

## Comments

- 2026-11-13. Published after the user approved the breakdown. `Absent` exists on backend `origin/main` (message code `STUDENT_ABSENT`) but not on `dev`; provider tests must run against the newest branch. The lecturer can reverse an absence.
