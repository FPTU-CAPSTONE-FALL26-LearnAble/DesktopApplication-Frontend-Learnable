# LearnAble Desktop

The Windows exam client of **LearnAble**, an accessibility-first exam and learning platform built as the SEP490 capstone project. Students use it on exam day, with or without a screen reader (NVDA), to sit an exam inside a restricted, fully accessible environment.

The app is built with Electron, React and Vite. It talks to the separate .NET backend, `Backend-LearnAble`. The web app, `Web-Frontend-LearnAble`, is the source of truth for the shared UI.

## Contents

- [What it does](#what-it-does)
- [Tech stack](#tech-stack)
- [Getting started](#getting-started)
- [Configuration](#configuration)
- [Commands](#commands)
- [Project structure](#project-structure)
- [Architecture in brief](#architecture-in-brief)
- [Testing](#testing)
- [Packaging](#packaging)
- [Working in this repo](#working-in-this-repo)
- [Troubleshooting](#troubleshooting)
- [Documentation](#documentation)

## What it does

The student's exam day, in the order the app walks them through it:

1. **Sign in** and confirm the exam.
2. **Wait to be checked in.** The lecturer checks the student in and opens the exam; the app learns about both by polling the schedule's entry status.
3. **Device check.** Camera and microphone/audio, on one screen, with the activity-record and camera-recording notices to accept.
4. **Take the exam** in an accessible player:
   - single-choice, multiple-choice, essay (including PlantUML diagram answers) and coding questions;
   - question and option audio, read aloud and audio cues that work alongside a screen reader;
   - keyboard shortcuts and camera-based hand gestures for navigation, configurable per student;
   - question flagging, a review list, and a briefing on start and resume.
5. **Submit and release.** After the backend confirms the submission receipt, the restrictions come off.

While the exam runs the app also:

- **Restricts the computer.** Fullscreen exam window, blocked shortcuts, forbidden-process and virtual-machine detection, clipboard clearing, capture exclusion and navigation rules. A native watchdog ends the restrictions if the app stops responding or the session's lease runs out.
- **Saves answers safely.** Each edit is stored locally, then synced with a revision number. After a network error the app asks what happened before retrying, so nothing is overwritten or submitted twice.
- **Reports activity.** It uploads the exam activity record and sends a heartbeat every 15–20 s so the examiner's Live Monitoring shows the student as connected.
- **Records proctoring video** when the exam requires it, and follows the exam's camera-unavailable policy.
- **Resumes** an interrupted attempt after a restart or a dropped connection.

An emergency exit, `Ctrl+Alt+Shift+F12`, always ends the restrictions at once. Windows security and Task Manager stay available.

## Tech stack

| Area | Choice |
|---|---|
| Shell | Electron 36 (sandboxed renderer, context isolation, typed preload bridge) |
| UI | React 19, React Router 7, Tailwind CSS 4, Radix UI / shadcn |
| State and data | Zustand, TanStack Query, React Hook Form, Zod |
| Code editor | CodeMirror 6 |
| Vision | MediaPipe Tasks Vision, served from local copies so exam rooms need no internet |
| Build | electron-vite, electron-builder (Windows portable and installer) |
| Native | C# helpers built with the .NET Framework compiler that ships with Windows: exam companion, watchdog, screen-reader probe |
| Tests | Vitest, Testing Library, axe-core |
| Language | TypeScript 5.8 |

## Getting started

### Prerequisites

- **Windows 11.** The native companion and watchdog are Windows-only.
- **Node.js 22** with npm (CI uses 22).
- Optional: the [Backend-LearnAble](../Backend-LearnAble) checkout and .NET 8, only for the contract tests.

### Run it against the local mock backend

```powershell
npm ci
copy .env.example .env.local
npm run mock:backend
```

In a second terminal:

```powershell
npm run dev
```

Sign in as `SE1234` with password `123`. The mock walks the whole exam day. Its control page at <http://127.0.0.1:4000/dev> lets you check the student in, open the exam or reset. See [fixtures/backend-mock/README.md](fixtures/backend-mock/README.md).

> **Restrictions are real in development too.** They last until the shift ends plus 10 minutes (at most 6 hours). To leave sooner, press `Ctrl+Alt+Shift+F12` or close the app; restart it to re-enter.

### Run it against a live backend

Point `VITE_API_BASE_URL` and `VITE_DEV_HTTP_API_HOSTS` at it (examples are in `.env.example`). Development builds allow plain HTTP only to the hosts listed in `VITE_DEV_HTTP_API_HOSTS`. Packaged builds require an absolute `https://` API root.

## Configuration

Only `VITE_*` keys are read. electron-vite loads `.env` and `.env.local` in every mode, then the mode's own files, which win:

| Command | Extra files loaded |
|---|---|
| `npm run dev` | `.env.development`, `.env.development.local` |
| `npm run dist:dev` | `.env.gcp`, `.env.gcp.local` |
| `npm run build`, `dist`, `dist:prod` | `.env.production` |

Never commit `*.local` files or `.env.production`.

| Variable | Purpose |
|---|---|
| `VITE_API_BASE_URL` | Backend API root including `/api/v1`. Builds refuse a relative or non-`https://` value. |
| `VITE_DEV_HTTP_API_HOSTS` | Hosts reachable over plain HTTP. `npm run dev` only; builds treat it as empty. |
| `VITE_PLANTUML_URL` | PlantUML server used to preview diagram answers. Empty means no preview, and no answer leaves the computer. |
| `VITE_AGENTATION`, `VITE_DEV_NAV`, `VITE_DEBUG_LOG`, `VITE_BROWSER_DEMO`, `VITE_GESTURE_PREVIEW` | Development tools and diagnostics. Ignored by packaged builds. |
| `VITE_MEDIAPIPE_WASM_URL`, `VITE_GESTURE_MODEL_URL`, `VITE_PERSON_MODEL_URL` | Override the bundled MediaPipe assets. |

Process environment variables (not read from `.env` files):

| Variable | Purpose |
|---|---|
| `LEARNABLE_DEBUG_NO_INPUT_HOOK=1` | Skip the native keyboard hook while diagnosing NVDA behavior. |
| `LEARNABLE_BACKEND_ROOT` | Backend checkout for the contract tests (default `../Backend-LearnAble`). `DOTNET_EXE` picks the SDK. |
| `MOCK_*` | Scenarios for the mock backend. |

Every variable is documented in [.env.example](.env.example).

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Run the app with hot reload (also builds the watchdog and vision assets) |
| `npm run mock:backend` | Start the local mock backend on port 4000 |
| `npm run check` | Typecheck, boundary check and all tests. Run before every review |
| `npm test` | Vitest only |
| `npm run typecheck` | `tsc -b` |
| `npm run check:boundaries` | Enforce the import rules between source packages |
| `npm run test:contract` | Check the desktop against the real backend's provider tests (needs `../Backend-LearnAble` and .NET 8) |
| `npm run test:recovery` | Launch real Electron sessions to test emergency recovery (about six minutes) |
| `npm run sync:check` | Verify the UI copied from the web repo is untouched |
| `npm run build` | Build without packaging |
| `npm run dist` | Build and package the Windows installer |
| `npm run dist:prod` | Package `release/prod/LearnAble-<version>-portable.exe` against production |
| `npm run dist:dev` | Package `release/dev/LearnAble-Dev-<version>-portable.exe` against the dev backend |
| `npm run release:preview` | Print the next release number |
| `npm run test:package-trust` | Fail if a build still contains development-only allowances |

## Project structure

```text
src/
  main/       Electron main process: lockdown, admission, sign-in session, token vault,
              native companion, recording, question audio, local audit
  preload/    The typed bridge (window.learnable); exposes no raw IPC
  renderer/   React UI
    app/        router, cross-feature routes and panels
    features/   exam-day, exam-taking, device-check, auth, a11y-profile
    api/        HTTP calls to the backend
    shared/     UI copied from the web repo (do not edit here)
    strings/    user-facing copy catalogs
  shared/     Types, domain values and wire schemas used by both processes
native/       C# helpers: exam-companion, demo-watchdog, screen-reader-probe
fixtures/     Local mock backend
scripts/      Build, contract-test, boundary, sync and recovery tooling
docs/         Architecture, integration, testing and decision records
```

## Architecture in brief

- **Main decides, the renderer asks.** Main owns the restriction state, admission to the attempt, the sign-in session and the refresh token (kept with Electron `safeStorage`). A renderer message is a request or an observation, never a decision.
- **One lockdown session at a time:** pre-flight → arming → admitting → active → suspended → released, with reversible controls undone in reverse order if arming fails.
- **Recovery comes first.** A watchdog and a fixed per-session lease guarantee the computer is released, even if the app crashes.
- **One mode for every build.** Development and packaged builds arm the same restrictions with the same lease and emergency exit.
- **Local audit only.** Main keeps a bounded security log on the computer (10 MB, 7 days) and never records keystrokes, clipboard contents, credentials or answer text.

Details are in [docs/architecture.md](docs/architecture.md) and the [decision records](docs/adr/).

## Testing

```powershell
npm run check
```

Tests sit next to the code as `*.test.ts(x)` and run in jsdom, with main-process tests opting into Node. Contract tests replay the backend's provider cases, and accessibility checks use axe. Passing automated tests do not prove what a screen reader says, so real-device and NVDA checks are tracked in [docs/manual-acceptance.md](docs/manual-acceptance.md). The full guide, including how to test lockdown code, is in [docs/testing.md](docs/testing.md).

CI (`.github/workflows/check.yml`) runs `npm run check` on every push and pull request. A pre-commit hook runs the typecheck and the boundary check.

## Packaging

`npm run dist:prod` builds against `https://api.learnable.site`. Create the gitignored `.env.production` first:

```text
VITE_API_BASE_URL=https://api.learnable.site/api/v1
VITE_PLANTUML_URL=<your PlantUML server>
```

`npm run dist:dev` builds a portable "LearnAble Dev" that keeps its own sign-in and settings. Create the gitignored `.env.gcp.local` with `VITE_API_BASE_URL=https://<dev-host>/api/v1` (plus `VITE_PLANTUML_URL`), and rebuild when the dev host changes.

- A build refuses an API root that a packaged app would reject (relative, or not `https://`).
- The portable build unpacks to `%TEMP%` on each launch, so it starts a few seconds slower than an installed app.
- Run `npm run test:package-trust` on anything you are about to hand out.
- **Build one package at a time.** Every build writes under `release/`, so two builds at once lock or replace each other's files and 7-Zip fails with "The system cannot find the file specified" or "Cannot open the file as archive". Before retrying a failed build, delete `release/<mode>/win-unpacked` and any `release/<mode>/*.7z`. The last step compresses about 320 MB and prints nothing for a minute or two; it is not stuck.

### Releases

Merging `develop` into `main` publishes a release: CI picks the version from the commit messages, builds the exe, and creates the tag and GitHub release. See [docs/releasing.md](docs/releasing.md).

## Working in this repo

- **UI copied from the web repo.** `src/renderer/shared` is synced unchanged from `Web-Frontend-LearnAble`. Change it there, then run `npm run sync:ui -- ../Web-Frontend-LearnAble`. See [UI_SYNC.md](UI_SYNC.md).
- **Copy.** User-facing text never goes inline. Import it from `@/strings`; new desktop copy goes in `src/shared/strings/desktop.ts`.
- **Boundaries.** Features expose a public `index.ts` and may not deep-import each other. `npm run check:boundaries` enforces this; see [docs/architecture.md](docs/architecture.md#source-layout-and-import-rules).
- **Vocabulary.** Use the terms in [GLOSSARY.md](GLOSSARY.md) and the text classes in [TYPOGRAPHY.md](TYPOGRAPHY.md).
- **Before a review,** run `npm run check`.

## Troubleshooting

| Symptom | Fix |
|---|---|
| Sign-in fails or nothing loads in `npm run dev` | Is `npm run mock:backend` running, and does `VITE_API_BASE_URL` point at it? |
| Network errors against a plain-HTTP backend | Add its `host:port` to `VITE_DEV_HTTP_API_HOSTS`. Packaged builds need HTTPS. |
| The computer is locked down and you need out | `Ctrl+Alt+Shift+F12`, or close the app. |
| Keyboard hook interferes with NVDA diagnosis | Start with `LEARNABLE_DEBUG_NO_INPUT_HOOK=1`. |
| `build:watchdog` fails | It needs the .NET Framework compiler that ships with Windows; run on Windows 11 with PowerShell. |
| `sync:check` fails | Someone edited `src/renderer/shared` by hand. Revert it and change the web repo instead. |
| Packaging fails in 7-Zip | See "Build one package at a time" above. |

## Documentation

- [docs/architecture.md](docs/architecture.md): how the app is put together, and how a lockdown session runs.
- [docs/backend-integration.md](docs/backend-integration.md): which backend endpoints are used and what is not wired yet.
- [docs/testing.md](docs/testing.md): the test layout and how to test lockdown code.
- [docs/releasing.md](docs/releasing.md): how release numbers are chosen and how to cut a release.
- [docs/manual-acceptance.md](docs/manual-acceptance.md): what still needs a real device, screen reader or backend.
- [docs/adr/](docs/adr/): the decisions behind the design.
- [fixtures/backend-mock/README.md](fixtures/backend-mock/README.md): the local mock backend.
- [UI_SYNC.md](UI_SYNC.md): syncing the shared UI from the web repo.
- [GLOSSARY.md](GLOSSARY.md) and [TYPOGRAPHY.md](TYPOGRAPHY.md): domain words and text classes.

## Team

LearnAble Capstone Team, SEP490.
