# `src/` directory map

Snapshot taken 2026-11-24. One line per directory. If the tree changes, regenerate it with `find src -type d | sort`.

The app is an Electron app split into four top-level parts: **main** (Node/Electron process), **preload** (the bridge between the two), **renderer** (the React UI) and **shared** (types used by both sides).

## `main/`: Electron main process (lockdown, security, OS integration)

`index.ts` is the app entry point.

| Dir | Purpose |
|---|---|
| `main/audit` | A bounded local security audit log. It records camera on/off events and other observations, and uploads/ingests them. It's kept separate from answer data. |
| `main/demo-recovery` | A time-limited recovery mode with no restrictions. It runs a lease plus a watchdog so a demo or broken session can exit lockdown safely. |
| `main/desktop-shell` | The app window, lifecycle, OS permission handling and its IPC. |
| `main/input` | Types for keyboard shortcuts the companion blocks (Alt-Tab, Win key, Alt-F4…). Task Manager is only observed, not blocked, so recovery stays possible. |
| `main/lockdown` | The core exam-lockdown coordinator: admission source, schedule admission, staff authorization, attempt polling, connectivity, submission receipts, window controls and recovery. |
| `main/navigation` | Navigation/request enforcement and the policy for which URLs and resources are allowed. Also builds isolated views for approved resources. |
| `main/preflight` | Pre-exam checks: works out the API root, has a backend client, and reviews the schedule/policy before entry. |
| `main/processes` | Launches the native "companion" helper over private pipes. It scans for forbidden processes and sends VM and input events back. |
| `main/secure-storage` | Token vault (encrypted storage for auth tokens) plus its IPC. |
| `main/security` | Signed-document verification (policy, admission, submission, status), trusted time, and checks on which renderer is allowed to call in. |
| `main/session` | The sign-in session: token renewal, what happens when a token is refused, and keeping the sign-in during an attempt. |
| `main/surfaces` | Lockdown "surface" controls: clipboard clear, screen-capture exclusion, notifications, input restrictions, and the readiness probes for them. |
| `main/vm` | Detects virtual machines using rough signs only (firmware vendor, system model, guest drivers). It never fingerprints the device. |

## `preload/`

Holds `index.ts`, which exposes the typed `desktop-api` to the renderer through the context bridge.

## `renderer/`: React UI

`index.html` and `main.tsx` are the renderer entry.

| Dir | Purpose |
|---|---|
| `renderer/api` | HTTP clients for the backend: auth, admission, attempt, answer, activity and so on. |
| `renderer/app` | App-level panels such as Preflight, Protected entry, Demo recovery, Blocked resource notice and outage speech. |
| `renderer/app/routes` | Top-level routes: exam entry, preflight, schedule/policy, protected start. |
| `renderer/app/dev` | The dev-only nav bar. |
| `renderer/app/dev/demos` | Demo routes for the assessment player, coding workspace, desktop home and test-day shell. |
| `renderer/app/dev/demos/assets` | Images used by the demos. |
| `renderer/app/dev/demos/data` | Fixture data for the demos. |
| `renderer/features` | Feature modules, one subfolder per feature (below). |
| `features/a11y-profile` | Student accessibility preferences, the settings button and readable text. |
| `features/a11y-profile/services` | Read-aloud (TTS) service. |
| `features/a11y-profile/store` | Store for a11y settings. |
| `features/auth` | Auth actions and the session queue. |
| `features/auth/store` | Auth store. |
| `features/device-check` | FR-37 device check: entry point and UI strings. |
| `features/device-check/components` | Page, camera preview, progress, key hints, device change. |
| `features/device-check/components/phases` | One component per phase: intro, camera, mic, audio, their error phases, and done. |
| `features/device-check/hooks` | `useDeviceCheck`. |
| `features/device-check/machine` | Device-check state machine, controller and mic-check logic. |
| `features/device-check/routes` | Device-check route. |
| `features/exam-day` | Test-day flow (TD-01..05): runtime, guard, gesture setup, formatting. |
| `features/exam-day/components` | Test-day shell, stepper tabs, status banner, footer, exam details. |
| `features/exam-day/hooks` | Exam handoff, server time, test-day screen. |
| `features/exam-day/machine` | Test-day controller: consent, entry status, attempt entry, gesture updates, errors. |
| `features/exam-day/routes` | Confirm exam, consent, devices, change password, gesture configuration, ended, and others. |
| `features/exam-day/store` | Test-day store. |
| `features/exam-taking` | The in-exam experience: gesture actions and strings. |
| `features/exam-taking/adapters` | Maps backend attempts into the shared AssessmentPlayer. |
| `features/exam-taking/api` | `useAttempt`. |
| `features/exam-taking/components` | Exam player, timer, receipt, gesture camera and gesture indicator. |
| `features/exam-taking/hooks` | Autosave, timer, gesture input, submission, player view. |
| `features/exam-taking/machine` | Attempt answers (including coding answers), backend submission, code runs, attempt identity. |
| `features/exam-taking/persistence` | Local storage for attempts, answers and submissions. |
| `features/exam-taking/routes` | `BackendAttemptRoute`, with many scenario tests. |
| `renderer/lib` | Small utilities (`debug`, `utils`), grouped by area below. |
| `lib/accessibility` | Element description and heading-context helpers. |
| `lib/auth` | Renderer-side token store. |
| `lib/autosave` | Autosave queue and answer storage. |
| `lib/gesture` | Gesture recognizer, configuration and gate. |
| `lib/keymap` | Keyboard shortcut map and `useKeymap`. |
| `lib/media` | Camera probe, microphone, audio outputs, virtual-camera blocklist. |
| `lib/time` | Server-clock sync. |
| `lib/vision` | MediaPipe asset loading and person detection. |
| `renderer/public` | Static assets. |
| `public/mediapipe` | MediaPipe models (face detector, gesture recognizer). |
| `public/mediapipe/wasm` | MediaPipe vision WASM runtimes. |
| `renderer/shared` | Shared UI code for the renderer (below). |
| `shared/a11y` | Live region, skip link, screen-reader announcer, route announcer. |
| `shared/strings` | English and Vietnamese string tables, and question-ID formatting. |
| `shared/tokens` | Design tokens (`tokens.css`). |
| `shared/ui` | The `cn` class helper. |
| `shared/ui/patterns` | Higher-level UI patterns. |
| `shared/ui/patterns/exam` | Exam UI patterns: AssessmentPlayer, answer options, code editor/coding workspace, exam shell, time bar… |
| `shared/ui/patterns/exam/tests` | Tests for those patterns. |
| `shared/ui/primitives` | shadcn-style primitives: button, dialog, card, checkbox, alert… |
| `shared/ui/primitives/tests` | Primitive tests. |
| `shared/ui/testing` | axe accessibility test helper. |
| `renderer/styles` | Global `index.css`. |
| `renderer/test` | Vitest setup. |
| `renderer/test/contracts` | Provider contract JSONs (auth, attempt, entry, gesture…) for API contract tests. |
| `renderer/types` | Device port types and the `learnable-api.d.ts` global typings. |

## `resources/`

App resources (`favicon.svg`).

## `shared/`: code used by main and renderer

| Dir | Purpose |
|---|---|
| `shared/contracts` | Wire and IPC contracts: desktop-api, attempt, auth, exam, entry status, audit ingestion, demo recovery… |
| `shared/domain` | Domain models: accessibility, attempt, auth, devices, enrollment, exam, entry status… |
