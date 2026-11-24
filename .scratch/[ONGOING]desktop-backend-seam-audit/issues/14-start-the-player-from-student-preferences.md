# 14: Start the player from student preferences

**What to build:** A student who set up their accessibility preferences on their profile finds the exam player already configured that way at the exam desk: speech rate, text size, zoom, contrast and audio feedback.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

**Source:** [Student preferences and gesture configuration](../spec.md#student-preferences-and-gesture-configuration)

- [ ] Student preferences are read once after sign-in.
- [ ] They supply the starting values for the player's speech rate, text size, zoom, contrast theme and audio feedback. Values outside what the player supports are clamped to the nearest supported value.
- [ ] Changes the student makes during an exam stay on this computer. The desktop never writes preferences.
- [ ] If the read fails or the student has no profile, the player uses its built-in defaults, tells the student that defaults are in use, and entry is never blocked.
- [ ] Preferences are not re-read during an attempt, so the player cannot change under the student.
- [ ] A new backend provider test exports recorded cases for a student with preferences and a student without a profile; the simulator and the contract gate use them.
- [ ] Tests cover applied starting values, no write-back, the fallback and its notice.
- [ ] `npm run check` and `npm run test:contract` pass.

## Comments

- 2026-11-13. Published after the user approved the breakdown. The preferences read is restricted to the Student role on `origin/main` and its response is not described in the generated Swagger; the backend source is the reference. Voice selection and preferred input method are returned too and may be applied where the player already has an equivalent setting.
