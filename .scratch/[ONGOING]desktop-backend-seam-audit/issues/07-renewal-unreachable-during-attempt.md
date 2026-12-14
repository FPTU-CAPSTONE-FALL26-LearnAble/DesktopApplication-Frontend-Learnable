# 07: Renewal unreachable during an attempt

**What to build:** When the sign-in cannot be renewed because the exam service cannot be reached, a student in an attempt keeps answering. Their work is kept on the device, renewal retries by itself, and nothing is cleared.

**Blocked by:** [06](06-sign-in-session-with-automatic-renewal.md)

**Status:** ready-for-agent

**Source:** [Renewal failure](../spec.md#renewal-failure)

- [x] The session distinguishes unreachable (network failure, timeout, server fault) from refused (a definitive rejection of the refresh token).
- [x] During an attempt, an unreachable renewal follows the existing service-disconnected path: the student is not signed out, answers continue into the local journal, and the existing connectivity announcements are used.
- [x] Renewal is retried automatically; when it succeeds, retained answers are sent and the student is told the connection was restored, once.
- [x] The stored session is never cleared because of an unreachable renewal.
- [x] The deadline is unaffected and remains truthful throughout.
- [x] Outside an attempt, an unreachable renewal leaves the student signed in and shows the ordinary connection error on the screen they are on.
- [x] Tests replay an outage across the token expiry: answers made during the outage are retained and delivered after recovery, with no sign-in screen shown.
- [x] `npm run check` passes.

## Comments

- 2026-11-13. Published after the user approved the breakdown.

- 2026-11-13. Implemented in 5f885dd on feat/windows-restricted-exam-client. The session's `refused` returns renewed, refused or unreachable. An unreachable renewal fails main's calls as ambiguous, so polling sees no contact. In the exam window it fails as a connection error the exam service never acted on (`unsent`). The answer machine keeps that operation pending and lets the student keep answering. It resends with backoff, and while answering is suspended, resuming sends it. The "restored" announcement is the existing ServiceConnectivity one; no new test joins it end to end. ADR 0013 (local) is amended. Known gap, out of scope: in a full outage (fetch itself throws, no 401), a save is still treated as uncertain. Answering then locks to "recovery required" after 3 retries, as before this ticket.
