# Isolated Backend Mock Server

A lightweight, zero-dependency Node.js HTTP server that mirrors the real LearnAble ASP.NET API endpoints. It is the only mock backend: the in-browser MSW mock was removed.

## Why this exists

1. **Both Main & Renderer Reach the Same Server:**
   Electron Main (`src/main/session`, `src/main/preflight`, `src/main/lockdown`) makes its own HTTP calls, so an in-page mock could never answer them. This HTTP server provides a single endpoint for both processes.
2. **Deterministic, No Overkill:**
   It keeps no client-side `localStorage` state machines, moving timer windows that expire while debugging, or synthetic digest simulations.
3. **Identical Swagger Contract:**
   Returns standard `ApiResponse<T>` envelopes with the exact field structures, enums, question schemas, and operation tracking expected by the production backend.

## How to run

Start the server:
```bash
npm run mock:backend
```
Listening on `http://127.0.0.1:4000`.

In `.env.development.local` (or `.env.local`):
```env
VITE_API_BASE_URL=http://127.0.0.1:4000/api/v1
VITE_DEV_HTTP_API_HOSTS=127.0.0.1:4000
```

## Available Endpoints

* `GET /health`: Health check
* `POST /api/v1/auth/login`: Student login (supports `SE1234` / `123`)
* `POST /api/v1/auth/refresh-token`: Rotates access and refresh tokens
* `GET /api/v1/auth/me`: Current student profile
* `GET /api/v1/StudentProfiles/me/preferences`: A11y preferences
* `GET /api/v1/gesture-configurations/current`: Gesture configuration. On by default: open palm → next, closed fist → previous, one finger/two fingers/thumb up/thumb down → options A–D (hold 500 ms, 0.7 confidence, release required). Start with `MOCK_GESTURES_ENABLED=false` for the backend's seed (off, no bindings)
* `GET /api/v1/me/shortcuts`: The student's own keyboard shortcuts: Alt+N / Alt+P next and previous question, Alt+1–4 options A–D, Alt+R read focus, Alt+A pause or resume audio. Start with `MOCK_SHORTCUTS=none` for none; `POST /dev/shortcuts` (`{"enabled": bool}`, or empty to flip) switches them for the next sign-in
* `GET /api/v1/me/exam-schedules`: Returns the exam schedule, `Published` until the exam is opened, then `Open`
* `GET /api/v1/me/exam-schedules/:id/entry-status`: Entry status for the current exam-day stage (see below)
* `GET /api/v1/me/exam-schedules/:id/activity-policy`: Activity logging policy and whether it is accepted
* `POST /api/v1/me/exam-schedules/:id/activity-consent`: Accepts the policy (`{ "accepted": true, "policyVersion": "activity-policy-v1" }`)
* `GET /api/v1/me/exam-schedules/:id/recording-policy`: Camera recording policy and whether it is accepted
* `POST /api/v1/me/exam-schedules/:id/recording-consent`: Accepts it (`{ "accepted": true, "policyVersion": "recording-policy-v1" }`)
* `GET /api/v1/me/exam-schedules/:id/attempt`: Existing attempt snapshot (404 until one is started)
* `POST /api/v1/me/exam-schedules/:id/attempt`: Starts the attempt; `409 ACTIVITY_CONSENT_REQUIRED`, then `409 RECORDING_CONSENT_REQUIRED`, while a needed notice is not accepted
* `GET /api/v1/exam-attempts/:id`: Current attempt snapshot with answers. Question 1 and its option A carry recorded audio (`audio: { url, expiresAt }`), with links that expire 10 minutes after each read, like the exam service's storage links
* `GET /media/audio/:file.wav?expires=…`: The recorded clips in `audio/` (Windows speech). `403` once the link has expired. The links are plain HTTP: main downloads them only because `127.0.0.1:4000` is in `VITE_DEV_HTTP_API_HOSTS` (packaged builds take HTTPS clips only). The exam window cannot fetch them itself while the exam policy is on, just as it cannot reach the real storage host
* `GET /api/v1/me/exam-schedules/:id/shift-image`: A signed link (`{ url, expiresAt }`, 10 minutes) to the examiner's shift image for the player header; `404` for any other schedule. The schedule list says `hasShiftImage: true`
* `GET /media/images/shift.png?expires=…`: The striped test image in `images/`. `403` once the link has expired. Main downloads it the same way as the audio clips
* `PUT /api/v1/exam-attempts/:id/answers/:questionId`: Saves answer with revision. The paper has two Essay questions (positions 11 and 12, before the Coding one): a Text essay with a 150-word limit and a PlantUml essay. An Essay answer is `{ "kind": "Essay", "text" }`, stored exactly as sent (`""` clears it); text over 100,000 characters, extra fields, or Essay on another question type gets `400 INVALID_ANSWER`
* `POST /api/v1/exam-attempts/:id/operations/status`: Operation status poll
* `POST /api/v1/exam-attempts/:id/submit`: Submits attempt & issues receipt
* `POST /api/v1/exam-attempts/:id/questions/:questionId/code-runs`: Runs the saved program of the paper's last question (C Coding, runtime `c-gcc-9.2.0`) against its 3 examples (`{ "operationId", "expectedRevision" }` → `202`). Refused with `409 CODING_REQUEST_REJECTED` when the revision is not the saved one, the program is blank, 10 runs are used up, or the attempt is closed; the `message` says which
* `GET /api/v1/me/coding-jobs/:id`: Polls a run: `Pending` for 0.7 s, `Running` until 1.5 s, then its result

### Scripted Coding results

There is no compiler. A run's result depends on what the saved program contains, checked in this order:

| Program contains | Result |
| --- | --- |
| `#error` | Compile error at that line |
| `MOCK_INFRA` | `InfrastructureFailed` (the sandbox failed) |
| `for (;;)` or `while (1)` | Time limit exceeded on every example |
| `NULL` | Runtime error, "Segmentation fault (core dumped)" |
| `% 2` | Every example passes |
| anything else | Prints nothing, so every example fails |

## Exam-day flow

Every sign-in walks the whole exam day, so each screen can be seen: sign in → confirm exam → wait for check-in → check devices → consent (activity record and camera recording on one screen) → wait for the exam to open → start → submit → wait for the lecturer to check the student out.

| Stage | Entry status | Screen |
| --- | --- | --- |
| `checkIn` | `NotCheckedIn`, schedule `Published` | Wait for check-in |
| `waiting` | `WaitingForOpen`, `Present`, `canEnterWaitingRoom` | Devices, consent, then the waiting room |
| `open` | `ReadyToStart`, `Present`, schedule `Open` | The app starts the exam |
| (submitted) | `Submitted`, `Present` | Receipt: wait for the lecturer to check you out |
| (checked out) | `CheckedOut`, `CheckedOut` | Receipt: checked out, Log out |

`MOCK_FLOW` picks how the stages move on:

* `auto` (default): checked in `MOCK_CHECKIN_SECONDS` (10) after the check-in screen first asks; opened `MOCK_OPEN_SECONDS` (20) after the last needed consent is accepted. With nothing to accept, opened `MOCK_WAITING_OPEN_SECONDS` (60) after the first waiting read. Checked out `MOCK_CHECKOUT_SECONDS` (15) after the first entry-status read once the attempt is submitted.
* `manual`: nothing moves until you press the lecturer buttons on the control page.
* `open`: starts open, as before, to go straight to the exam.

Starting an attempt before the exam is open is refused with `409 EXAM_NOT_OPEN`. Checking the student out before the attempt is submitted is refused with `409`, as on the exam service, where only the lecturer can check a student out and only after submission. A sign-in while an attempt is under way keeps the stage, so resuming still works.

Control page: **http://127.0.0.1:4000/dev**, with buttons to check the student in, open the exam, check the student out, reset, simulate a network outage, and toggle no exams and gesture settings, plus the consent scenarios below. It shows the stage, the auto countdowns and the consent state.

## Consent screens

Both notices (activity record, camera recording) live in `consent.mjs`. Each runs one **scenario**, picked on the control page (Consent screens → Save), with `POST /dev/consent`, or at start-up. A pick stays across sign-ins; the consent records and the one-off failures start again at every sign-in, so signing in again replays the scenario. Both are `normal` by default; set the other notice to `off` to go straight to the one you are testing.

| Scenario | What the desktop should show |
| --- | --- |
| `normal` | The notice; I agree saves it and the flow continues |
| `accepted` | No screen: consent for this version is on file |
| `off` | No screen: logging is off / this exam is not recorded |
| `version-change` | I agree is refused (`INVALID_*_CONSENT`) and the policy is now v2: for recording the screen shows the notice again with "was updated"; for activity it shows the save error and Try again reads v2 |
| `switched-off` (recording only) | I agree is refused `RECORDING_DISABLED`; the re-read finds nothing to accept and the flow continues |
| `load-fails-once` / `accept-fails-once` | 503 once: "check the connection", Try again works |
| `load-drops-once` / `accept-drops-once` | The connection is cut once (a network failure, like pulling the cable); Try again works |
| `load-forbidden` / `accept-forbidden` | 403 `*_FORBIDDEN`: blocked, see the invigilator |
| `load-not-found` | 404 `*_NOT_FOUND`: blocked, see the invigilator |
| `accept-not-allowed` | 409 `*_NOT_ALLOWED`: blocked, see the invigilator |
| `accept-locked` | 409 `ACTIVITY_CONSENT_LOCKED` / `CONSENT_LOCKED`: blocked, see the invigilator |
| `start-refuses-new-version` | No screen at first; the start is refused once with `*_CONSENT_REQUIRED` and the policy moves to v2, so the notice comes back, then the exam starts |
| `start-refuses` (recording only) | Consent is on file but every start is refused: the start error screen, not a loop |

Also on the control page: **Camera stops working** (`Block`, `AllowWithFlag`, `Allow`) for the recording notice's last section, and **Answer consent requests after** (0 to 10 s) to see the loading and saving states.

Start-up equivalents: `MOCK_ACTIVITY_SCENARIO`, `MOCK_RECORDING_SCENARIO`, `MOCK_CAMERA_POLICY`, `MOCK_CONSENT_DELAY_MS`. The older `MOCK_ACTIVITY_ENABLED=false` and `MOCK_RECORDING_REQUIRED=false` still mean `off`.

## Activity logging upload

Once activity logging is on and accepted, the desktop registers an activity session and uploads event batches
(`POST /api/v1/exam-attempts/{attemptId}/activity-sessions` and `.../activities/batch`). The mock checks them like the
exam service: schema version 1, 1..100 events, the per-event metadata allow-list, duplicates on an identical resend,
`ACTIVITY_EVENT_CONFLICT` on a changed one, and the upload window (deadline or submission + 10 minutes). Each stored
batch is printed as `[MockBackend] Activity +N: ...`.

* `GET /dev/activity-log`: Sessions and stored events, in sequence order.
* `POST /dev/activity-upload`: `{ "mode": "normal" | "fails-once" | "window-closed" }`. Start-up equivalent: `MOCK_ACTIVITY_UPLOAD`.

## Live monitoring heartbeat

While the attempt is active the desktop sends `POST /api/v1/exam-attempts/{attemptId}/monitoring/heartbeat` every 15–20 s
(`{ clientSessionId, sequenceNumber, cameraStatus }`). The mock checks it like the exam service: the first
`clientSessionId` is kept (`MONITORING_SESSION_CHANGED` otherwise), only a higher sequence number moves Last seen, and an
attempt that is no longer active answers 409. Each accepted beat is printed as `[MockBackend] Heartbeat #N`.

* `GET /dev/monitoring`: Last seen, sequence number, session and the connection the Examiner would see (`Online`, `Stale` at 45 s, `Offline` at 90 s, `NotApplicable` once the attempt is over).

## Proctoring camera recording

When camera recording is required (the recording consent scenario is not `off`), the desktop records the camera while the
attempt is active and uploads it as `recording.mjs` checks it, like the real service:

* `POST /api/v1/exam-attempts/{attemptId}/recordings` `{ clientRecordingId }`: one session per id (the same id returns the same session), refused without consent (`RECORDING_CONSENT_REQUIRED`) or after the attempt ended (`ATTEMPT_FINALIZED`).
* `POST /api/v1/proctoring-recordings/{id}/segments/upload-url`: MP4 metadata, size, SHA-256, offset and duration; reused numbers, overlapping times and segments outside the capture window are refused.
* `PUT /api/v1/proctoring-recordings/{id}/segments/{n}/content` (with the sign-in): size and checksum must match.
* `POST .../segments/{n}/complete`: checks the MP4 `ftyp` header only (the real service runs ffprobe) and saves the file to `%TEMP%/learnable-mock-recordings/<recordingId>/<n>.mp4`, so it can be played back.
* `POST /api/v1/proctoring-recordings/{id}/complete` `{ lastSequenceNumber }`: `202 Finalizing` while numbers are missing.
* `GET /dev/recordings`: every session, its segments and its missing numbers.

## Dev Control Hooks

* `GET /dev`: The control page above
* `GET /dev/flow`: Current stage, mode and countdowns
* `POST /dev/flow`: Sets the stage (`{ "stage": "checkIn" | "waiting" | "open" | "checkOut" | "reset" }`); `checkOut` is the lecturer checking the student out and needs a submitted attempt

* `POST /dev/reset`: Resets the exam-day stage, attempt, answers and consent records to initial state (no attempt started); the consent scenarios are kept
* `POST /dev/network`: Simulates an outage without restarting the server (`{ "mode": "online" | "unreachable" | "lose-responses" }`, or no body to toggle online/unreachable). `unreachable` drops every API connection, as when the service cannot be reached; `lose-responses` applies each request and then drops the connection, as when a save lands but its answer is lost. `/dev` stays reachable. Use this instead of stopping the server: a restart creates a new attempt, so the app's saved answers can no longer be recovered (404 "Attempt not found")
* `POST /dev/empty`: Toggles empty schedules (`items: []`, simulating live backend currently)
* `POST /dev/gestures`: Saves a new gesture configuration version, turning gestures on/off (`{ "enabled": false }`, or no body to toggle). The next sign-in then asks the student to update this computer's gesture settings
* `POST /dev/shortcuts`: Switches the student's own keyboard shortcuts on or off (`{ "enabled": false }`, or no body to toggle). The next sign-in reads them
* `POST /dev/consent`: Sets the consent scenarios (`{ "activity": "normal", "recording": "version-change", "cameraPolicy": "Block", "delayMs": 1500 }`; any field may be left out)
* `POST /dev/activity`: Switches the activity notice between `normal` and `off` (`{ "enabled": false }`, or no body to toggle)
* `POST /dev/recording`: Switches the recording notice between `normal` and `off` (`{ "required": false }`, or no body to toggle)
* `POST /dev/extend`: Extends current attempt deadline by N minutes (`{ "minutes": 10 }`)
