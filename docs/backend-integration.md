# Backend integration

The desktop talks only to the existing LearnAble backend (`Backend-LearnAble`, ASP.NET), through `VITE_API_BASE_URL`. Every response is an `ApiResponse<T>` envelope. When the backend repo has several branches, the newest one is the reference, not the deployed Swagger.

## Endpoints in use

Routes are relative to the API root (`…/api/v1`).

### Called by the main process

Main makes these calls itself, with its own copy of the sign-in. It follows no redirects and caps response size.

| Route | Used for | Code |
|---|---|---|
| `GET /me/exam-schedules/{id}/entry-status`, `GET /auth/me` | Pre-flight: who the student is and whether they may enter | `main/preflight/schedule-source.ts` |
| `GET` / `POST /me/exam-schedules/{id}/attempt` | Admission: read the attempt, or start it at most once | `main/lockdown/admission-source.ts` |
| `GET /exam-attempts/{id}` | Polling every 10 s, deadline changes, and reading the submission receipt | `main/lockdown/admission-source.ts` |
| `POST /auth/refresh-token`, `POST /auth/logout` | Renewing and ending the sign-in | `main/session/sign-in-session.ts` |

### Called by the renderer

| Route | Used for | Code |
|---|---|---|
| `POST /auth/login`, `GET /auth/me`, `POST /auth/change-password`, `POST /auth/logout` | Sign-in, the required password change, and signing out a token main never held | `renderer/api/auth.ts` |
| `GET /me/exam-schedules`, `GET /me/exam-schedules/{id}/entry-status` | Finding today's exam, and polling for check-in and opening | `renderer/api/testDay.ts` |
| `GET /studentprofiles/me/preferences` | The student's accessibility settings | `renderer/api/preferences.ts` |
| `GET /gesture-configurations/current` | Gesture bindings | `renderer/api/gestureConfiguration.ts` |
| `GET /me/shortcuts` | The student's own exam keyboard shortcuts (FR-52), read at sign-in | `renderer/api/userShortcuts.ts` |
| `GET …/activity-policy`, `POST …/activity-consent` | The activity-record notice | `renderer/api/activity.ts` |
| `GET …/recording-policy`, `POST …/recording-consent` | The camera-recording notice | `renderer/api/recording.ts` |
| `GET /exam-attempts/{id}` | Opening the admitted attempt in the player | `renderer/api/attempt.ts` |
| `PUT /exam-attempts/{id}/answers/{questionId}`, `POST …/operations/status` | Saving answers with revisions, and checking saves whose outcome is unsure | `renderer/api/attempt.ts`, driven by `features/exam-taking/answers/openAttemptAnswers.ts` |
| `POST /exam-attempts/{id}/submit` | Submitting, with one operation ID so a retry never submits twice | `renderer/api/attempt.ts`, driven by `features/exam-taking/submission/openBackendSubmission.ts` |
| `POST /exam-attempts/{id}/questions/{questionId}/code-runs`, `GET /me/coding-jobs/{id}` | Running a coding answer against its examples | `renderer/api/coding.ts` |
| `POST /exam-attempts/{id}/activity-sessions`, `POST …/activities/batch` | Uploading the activity record: one session per launch, numbered events in batches, kept on the computer until confirmed | `renderer/api/activity.ts`, driven by `features/exam-taking/activity/recorder.ts` |
| `POST /exam-attempts/{id}/monitoring/heartbeat` | Live Monitoring: a heartbeat every 15–20 s while the attempt can be answered. The session ID and sequence number are kept per attempt, because the backend refuses a new session (`MONITORING_SESSION_CHANGED`) and ignores a sequence number that is not higher | `renderer/api/monitoring.ts`, driven by `features/exam-taking/monitoring/heartbeat.ts` |

### Rules for these calls

- **Unknown fields are ignored.** Unknown values in safety-relevant enums are rejected ([ADR 0012](adr/0012-tolerate-unknown-response-fields-keep-safety-enums-closed.md)).
- **Plain HTTP only in development.** Packaged builds require an `https:` root. The backend image serves plain HTTP on port 8080, so a deployment needs TLS in front of it. Development builds also allow plain HTTP to the hosts in `VITE_DEV_HTTP_API_HOSTS`. Those hosts are added to the window's `connect-src`, and the server must allow CORS from `http://localhost:5173`.
- **Retired routes stay out.** `npm run check:boundaries` fails if an enrollment route, an exam-session route or a WebSocket client appears in production code.

## Not wired yet

The backend has gained student routes that the desktop does not call yet:

| Backend route | Added | Effect of not calling it |
|---|---|---|
| `POST /exam-attempts/{id}/recordings`, segment upload URL / complete | 2026-11-15 | Recording consent is collected, but nothing is recorded or uploaded. The heartbeat therefore reports the camera as `Unknown`. |

The backend has no signed policy, admission, status, receipt or staff endpoints. The desktop does not expect any ([ADR 0014](adr/0014-remove-the-schema-v1-signed-pipeline.md)).

## Contract tests

The desktop's adapters are checked against the backend's own provider tests. These run the real controllers in an in-memory test host:

```powershell
npm run test:contract
```

This needs .NET 8 and the backend checked out next to this repo (`../Backend-LearnAble`). Set `LEARNABLE_BACKEND_ROOT` to use another checkout, or `DOTNET_EXE` to use another SDK. The runner:
1. runs each provider test;
2. exports fresh cases into a temporary folder;
3. runs the matching desktop tests against those cases.

A missing export fails the run; it never falls back to old cases. It also runs probes that break a copy of the cases and checks that the desktop tests catch the break.

Each contract can be run on its own: `npm run test:contract:<name>`, where the name is `auth`, `session`, `password`, `preferences`, `gestures`, `schedules`, `entry` or `attempt`.

Ordinary `npm test` uses the checked-in cases in `src/renderer/test/contracts/`. That keeps it fast and offline, but it is not proof of compatibility with today's backend. To refresh them, see [the contracts README](../src/renderer/test/contracts/README.md).

## Mock backend

`fixtures/backend-mock` is a dependency-free Node server on port 4000. It copies the real routes and envelopes and walks a whole exam day. Main and the renderer both reach it, so it covers admission and polling too. How to drive it is in its [README](../fixtures/backend-mock/README.md).
