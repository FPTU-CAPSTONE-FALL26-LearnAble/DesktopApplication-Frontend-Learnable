# LearnAble Desktop

LearnAble Desktop is the Windows exam app of the LearnAble capstone. A student uses it on exam day to:
- sign in, confirm their exam and wait to be checked in;
- check the camera and audio, and accept the activity and recording notices;
- take the exam in an accessible player while the app restricts the computer.

While the exam runs, the app also uploads the activity record and sends a heartbeat every 15–20 s, so the examiner's Live Monitoring shows the student as connected.

The app is built with Electron, React and Vite. The backend is the separate .NET project `Backend-LearnAble`.

## Getting started

You need Node.js with npm, and Windows 11 for the native parts (the watchdog builds with the .NET Framework 4.x compiler that ships with Windows).

```powershell
npm ci
copy .env.example .env.local
npm run mock:backend
```

In a second terminal:

```powershell
npm run dev
```

Sign in as `SE1234` with password `123`. The mock walks the whole exam day; its control page at http://127.0.0.1:4000/dev lets you check the student in, open the exam or reset. See [fixtures/backend-mock/README.md](fixtures/backend-mock/README.md).

> **Restrictions last until the shift ends plus 10 minutes** (at most 6 hours), in development as in a packaged build. To leave sooner, press `Ctrl+Alt+Shift+F12` or close the app; restart it to re-enter.

To use the live backend instead, point `VITE_API_BASE_URL` and `VITE_DEV_HTTP_API_HOSTS` at it (the examples are in `.env.example`). Development builds allow plain HTTP only to the hosts listed there. Packaged builds require an absolute `https://` API root.

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Run the app with hot reload |
| `npm run mock:backend` | Start the local mock backend on port 4000 |
| `npm run check` | Typecheck, boundary check and all tests: run before every review |
| `npm test` | Vitest only |
| `npm run test:contract` | Check the desktop against the real backend's provider tests (needs `../Backend-LearnAble` and .NET 8) |
| `npm run test:recovery` | Launch real Electron sessions to test emergency recovery (about six minutes) |
| `npm run sync:check` | Verify the UI copied from the web repo is untouched |
| `npm run build` / `npm run dist` | Build, or build and package the Windows installer |
| `npm run dist:prod` | Package `release/prod/LearnAble-<version>-portable.exe` against `https://api.learnable.site` (`.env.production`, gitignored: create it with `VITE_API_BASE_URL=https://api.learnable.site/api/v1`, and `VITE_PLANTUML_URL` for diagram previews; left empty, previews are off and no answer leaves the computer) |
| `npm run dist:dev` | Package `release/dev/LearnAble-Dev-<version>-portable.exe` against the dev backend set in `.env.gcp.local` |
| `npm run test:package-trust` | Fail if a build still contains development-only allowances |

A pre-commit hook runs the typecheck and the boundary check.

**Packaging.** A build refuses an API root that a packaged app would reject (relative, or not `https://`). The dev package is a single portable .exe, not an installer: it unpacks to `%TEMP%` on each launch, so it starts a few seconds slower. It is named "LearnAble Dev" and keeps its own sign-in and settings. `.env.gcp.local` is gitignored; create it with `VITE_API_BASE_URL=https://<dev-host>/api/v1` and `VITE_PLANTUML_URL` for diagram previews, and rebuild when the dev host changes.

**Build one package at a time.** Every build writes under `release/`, so two builds running at once (say, one in your terminal and one started by an agent) lock or replace each other's files. 7-Zip then fails with "The system cannot find the file specified" or "Cannot open the file as archive". Before retrying a failed build, delete `release/<mode>/win-unpacked` and any `release/<mode>/*.7z`. The last step (after `signing … elevate.exe`) compresses about 320 MB and prints nothing for a minute or two; it is not stuck.

## Where things are

```text
src/
  main/       Electron main process: lockdown, admission, sign-in session, native companion, audit
  preload/    The typed bridge (window.learnable); exposes no raw IPC
  renderer/   React UI
    app/        router, cross-feature routes and panels
    features/   exam-day, exam-taking, device-check, auth, a11y-profile
    api/        HTTP calls to the backend
    shared/     UI copied from the web repo (do not edit here)
  shared/     Types and schemas used by both processes
```

`src/renderer/shared` is copied from the web repository. Change it there, then sync: see [UI_SYNC.md](UI_SYNC.md).

## Documentation

- [docs/architecture.md](docs/architecture.md): how the app is put together, and how a lockdown session runs.
- [docs/backend-integration.md](docs/backend-integration.md): which backend endpoints are used and what is not wired yet.
- [docs/testing.md](docs/testing.md): the test layout and how to test lockdown code.
- [docs/manual-acceptance.md](docs/manual-acceptance.md): what still needs a real device, screen reader or backend.
- [docs/adr/](docs/adr/): the decisions behind the design.
- [GLOSSARY.md](GLOSSARY.md): the domain words, and which ones to avoid.
- [TYPOGRAPHY.md](TYPOGRAPHY.md): which text classes to use.
