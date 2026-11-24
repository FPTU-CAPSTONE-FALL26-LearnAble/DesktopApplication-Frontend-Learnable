# 09: Change a required password

**What to build:** A student whose account requires a password change can do it inside the desktop app and then sign in, instead of being stopped with no way forward.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

**Source:** [Change password](../spec.md#change-password)

- [x] A change-password screen appears only when sign-in or session restore reports that the account must change its password. There is no other entry point to it.
- [x] The screen collects the current password, the new password and a confirmation, each with a visible label and an accessible name.
- [x] A mismatch between the new password and its confirmation is reported locally before anything is sent.
- [x] The exam service's rejection messages are shown as one announced error summary, with focus moved to it; they are not attached to individual fields.
- [x] On success the desktop returns to sign-in with a spoken confirmation that the password was changed and the student must sign in again.
- [x] The token used for the change is held in memory for that screen only and is never written to the vault. Leaving the screen discards it.
- [x] A wrong current password, a network failure and an expired temporary token each produce a distinct, plain message.
- [x] A new backend provider test exports recorded cases for a successful change and a rejected change; the simulator and the contract gate use them.
- [x] Route-level tests cover the appearance condition, local mismatch, announced rejection, success and keyboard operation.
- [x] `npm run check` and `npm run test:contract` pass.

## Comments

- 2026-11-13. Published after the user approved the breakdown. On `origin/main` the exam service blocks every protected route for these accounts with a 403 and the stable code `PASSWORD_CHANGE_REQUIRED`, except reading the current user and changing the password.
- 2026-11-14. Implemented on `feat/windows-restricted-exam-client` in 4240daa. Backend provider test `tests/LearnAble.Tests/DesktopPasswordChangeContractTests.cs` is written but not committed in the backend repo. The ADR 0013 note sits under the gitignored `docs/`.
