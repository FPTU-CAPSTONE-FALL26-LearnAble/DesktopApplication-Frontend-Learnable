# 08: Renewal refused during an attempt

**What to build:** When the exam service refuses to renew a sign-in during an attempt, the student is not thrown out of the exam. Answering pauses with a spoken explanation, the student signs in again as the same student without leaving the lockdown session, and their retained work is sent.

**Blocked by:** [06](06-sign-in-session-with-automatic-renewal.md)

**Status:** ready-for-agent

**Source:** [Renewal failure](../spec.md#renewal-failure)

- [x] A refused renewal during an attempt adds a new suspension reason to the lockdown state. It pauses answering, never releases restrictions by itself, and never creates or submits anything.
- [x] A re-sign-in prompt appears inside the lockdown session, announced once, with focus moved to it. The deadline stays visible and keeps running.
- [x] Signing in as the admitted candidate clears the suspension, re-reads the same attempt, and replays the local journal. The attempt identity and deadline are unchanged.
- [x] Signing in as any other account is rejected with a clear message; the prompt stays and the session is not replaced.
- [x] An account that now requires a password change is told so at the prompt and is not admitted.
- [x] Answers typed before the pause are retained and delivered after re-sign-in.
- [x] Outside an attempt, a refused renewal clears the session and returns to sign-in with a message that the student must sign in again.
- [x] Other suspension reasons present at the same time are preserved independently.
- [x] Tests replay a refusal mid-attempt using the recorded refusal case: same-candidate recovery, other-account rejection, journal replay, and the outside-attempt path.
- [x] `npm run check` passes.

## Comments

- 2026-11-13. Published after the user approved the breakdown. The exam service refuses renewal when the refresh token is revoked or expired, or the account was deactivated or reset; it also re-validates role, membership and security version on every request.

- 2026-11-13. Implemented in f24f833 on feat/windows-restricted-exam-client. Main's sign-in session asks the lockdown (`holdRefusedSignIn`) whenever renewal is refused. During an admitted attempt it adds the `sign-in-refused` suspension, keeps the vault, never presents the dead refresh token again, and answers `held`. The exam window treats that like unreachable (the request is unsent and the answer stays pending), and main's polling sees no contact. The reconnection window does not raise `service-disconnected` while only the sign-in is refused. `SignInAgainPanel` logs in and sends the pair to `lockdown.resumeSignIn`. Main checks `/auth/me` with the new token alone (candidate id, mustChangePassword) before keeping it, then clears that reason and re-reads the attempt. Outside an attempt, the sign-in screen shows "Your sign-in has ended." ADR 0013 (local) is amended. Known limits: a rejected other-account sign-in is not logged out on the exam service, and the re-sign-in prompt is not yet checked with NVDA on a real device.

