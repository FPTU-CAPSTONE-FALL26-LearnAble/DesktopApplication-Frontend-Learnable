# Main reads the existing backend and owns the local schedule policy

Accepted 2026-11-13. Supersedes the parts of [ADR 0004](0004-verify-signed-exam-authority-in-main.md) that require a backend-signed exam policy for a real schedule.

The backend cannot be changed. It offers no policy, admission, receipt-signing, status-signing, staff or audit-ingestion endpoints. For a real schedule, Electron main therefore:

- makes the authenticated HTTPS reads itself (`GET /me/exam-schedules/{scheduleId}/entry-status` and `GET /auth/me`) with the sign-in held in the token vault, so the renderer cannot supply or alter the result;
- requires an absolute HTTPS API root, no redirects and bounded responses, and sends the sign-in nowhere else. A development build (never a packaged one) may also use plain HTTP for hosts named in `VITE_DEV_HTTP_API_HOSTS`, so main-owned calls can be tested before the exam service has TLS; the sign-in then crosses that network in clear text, which is accepted for development test servers only. The allowlist is compiled out of production builds like the development trust keys (`npm run test:package-trust`);
- takes the enrollment identity from the entry status (discovery has none) and permits review only while the state is waiting for open, ready to start or in progress, and, for waiting and starting, only when the exam service's matching permission flags allow it (absent and unrecognised states never permit review);
- builds a versioned local policy (`schemaVersion` 2, `authority: "main-local"`) from a fixed default: required and optional readiness, clipboard clearing, and empty navigation, forbidden-application and assistive-tool lists until an institution supplies them. It lives for five minutes and each pre-flight is used once.

Only the isolated development fixture remains signed (schema version 1, pinned development key, trust excluded from packaged builds). A signed document can no longer describe a real schedule, and the renderer can no longer present any policy for one.

## Weaker guarantee, accepted

The local policy and the entry decision are **not backend-signed evidence**. A student who controls the Windows device can tamper with main or its network path, and the desktop cannot show a third party that the backend approved a particular policy or eligibility decision. HTTPS and the in-main read stop a compromised renderer from forging a result; they do not stop a compromised device. The UI says plainly that the rules are the app's default and not issued by the exam service. A local-policy pre-flight uses the student-owned profile and cannot arm lockdown; admission, receipts, status and staff operations are reworked in later tickets on the same terms.

## Amendment 2026-11-14: the stable refusal code may be read from a response body

Main carried nothing from the body of a refused request, so every refusal of the start route looked the same and a conflict was always treated as a creation race. Main may now read **one** thing from a refusal body: the first entry of its error list, read within a 4 KiB bound and accepted only when it matches the stable-code pattern (`^[A-Z][A-Z0-9_]{0,63}$`). Nothing else from the body (message text, other errors, data) is read or carried. A body that is oversized, unreadable or carries no matching code yields no code.

A conflict from the start route that carries a known start-refusal code (`EXAM_NOT_OPEN`, `CHECK_IN_REQUIRED`, `CAMERA_REQUIRED_UNAVAILABLE`, `ENTRY_WINDOW_CLOSED`, `EXAM_UNAVAILABLE`, `PAPER_UNAVAILABLE`, `TIMING_CONFIGURATION_CONFLICT`) is a typed refusal: main releases the restrictions exactly as for any failed admission, under the reason `start-refused:<code>`, and the exam window tells the student to wait, see the invigilator, or report an exam problem. Only a conflict with no recognised code is still treated as a possible creation race and answered with a read-only lookup; creation is still attempted at most once per admission ([ADR 0007](0007-main-admits-the-student-to-the-attempt.md)).
