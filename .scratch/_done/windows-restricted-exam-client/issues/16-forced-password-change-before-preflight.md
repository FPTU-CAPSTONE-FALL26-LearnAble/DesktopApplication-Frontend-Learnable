# 16: Handle required password change before pre-flight

**What to build:** A student whose account requires a password change can complete it outside lockdown and sign in again before selecting an exam.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

**Source:** [Backend integration and delivery gates](../spec.md#backend-integration-and-delivery-gates)

- [ ] Recognize the backend account flag and the PASSWORD_CHANGE_REQUIRED response. Explain the next step accessibly before fetching schedules or starting pre-flight.
- [ ] Verify an available password-change flow backed by the existing API before showing a link. If the handoff is unavailable, show an actionable account-state message and keep exam entry blocked.
- [ ] Require a fresh desktop sign-in after the password change. Confirm that ordinary sign-in and schedule selection continue to work.
- [ ] Align simulator responses and cover both account states against fresh backend provider exports. Run the contract gate and report any remaining failures.

## Comments

- 2026-11-09. Published after the user approved the backend integration breakdown. This entry records planned work and acceptance criteria.
