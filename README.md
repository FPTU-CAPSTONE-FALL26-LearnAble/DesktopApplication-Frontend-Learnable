# LearnAble Desktop

LearnAble Desktop is the Windows exam app of the LearnAble capstone. A student uses it on exam day to:
- sign in, confirm their exam and wait to be checked in;
- check the camera and audio, and accept the activity and recording notices;
- take the exam in an accessible player while the app restricts the computer.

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

> **Can't enter the exam?** Your env file must contain `VITE_DEV_SCHEDULE_PROFILE=demo`. Without it the app uses the production (`student-owned`) profile. That profile is not enabled yet, so entry always fails with `entry-failed`.
>
> **Restrictions end after 5 minutes?** That is the demo lease. Add `VITE_DEV_LEASE_MINUTES=120` (whole minutes, 5 to 360) to run a full exam, then restart `npm run dev`.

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
| `npm run test:package-trust` | Fail if a build still contains development-only allowances |

A pre-commit hook runs the typecheck and the boundary check.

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
