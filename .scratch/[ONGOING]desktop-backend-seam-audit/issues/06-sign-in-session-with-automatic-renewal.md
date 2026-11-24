# 06: Sign-in session with automatic renewal

**What to build:** A student who signs in stays signed in for the whole exam. The sign-in renews itself before it expires, for calls made by the exam window and by main alike, and the student never sees a refusal caused by expiry while the exam service is reachable. Signing out ends the sign-in on the exam service too.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

**Source:** [Sign-in session](../spec.md#sign-in-session-new-deep-module-in-main)

- [x] Main owns the sign-in session behind a small interface: obtain a currently valid access token, report that a token was refused, sign in with a freshly issued pair, sign out. Timing, rotation and storage are hidden behind it.
- [x] The protected vault holds the access token, the refresh token and the access-token expiry. The refresh token never crosses the bridge to the exam window.
- [x] Renewal is proactive when about two minutes of validity remain, using the expiry the exam service returned, never a hardcoded lifetime.
- [x] A request refused for expiry triggers one renewal and is retried once with the renewed token, in the exam window and in main-owned calls.
- [x] Renewal is serialized: concurrent callers share one in-flight renewal, so a rotated refresh token is never presented twice.
- [x] The renewed pair is written to the vault immediately on response.
- [x] Main's schedule review, admission, attempt polling and receipt confirmation obtain their token from the session.
- [x] A vault that holds only today's single access token is treated as a session with no refresh token: usable until it expires, then a fresh sign-in.
- [x] Sign-out calls the exam service's logout with the refresh token on a best-effort basis and clears the vault whether or not the call succeeds.
- [x] A new backend provider test exports recorded cases for renewal success, renewal refusal and logout; the simulator and the contract gate use them.
- [x] Tests drive the session through main's injected fetch port and the exam window through the simulated network: a save made after the access token expires succeeds without the student seeing an error.
- [x] A new ADR records that main owns the refresh credential and serializes rotation.
- [x] `npm run check` and `npm run test:contract` pass.

## Comments

- 2026-11-13. Published after the user approved the breakdown. Backend facts on `origin/main`: access token 15 minutes by default with zero clock tolerance, refresh token 7 days, both overridable by deployment; each renewal revokes the refresh token it used; refresh and logout are anonymous and take the refresh token in the body. What happens when renewal fails during an attempt is tickets 07 and 08; until they land, a failed renewal keeps today's behaviour.

- 2026-11-13. Implemented in eae6b11 on feat/windows-restricted-exam-client. The backend provider test `tests/LearnAble.Tests/DesktopSessionContractTests.cs` is written on Backend-LearnAble `main` but not committed yet. The renderer still makes the login request, so the refresh token passes through the exam window once (recorded in ADR 0013).
