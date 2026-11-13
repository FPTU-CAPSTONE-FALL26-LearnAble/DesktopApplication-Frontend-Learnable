# LearnAble Desktop

Electron + React application for student exam-day check-in, device checks and accessible exam taking. This repository uses npm and a single Electron/Vite build; the packages below are source ownership boundaries, not separate npm packages.

Main builds as `out/main/index.js`; the sandboxed preload is explicitly bundled as CommonJS at `out/preload/index.cjs`. Sandboxed Electron preloads cannot use an ESM `.mjs` entry. Keep the configured preload filename and BrowserWindow preload path aligned without disabling the sandbox.

## Structure

```text
src/
  main/
    index.ts                  # compose startup after Electron readiness
    desktop-shell/            # windows, kiosk, lifecycle, permissions, exam IPC
    secure-storage/           # encrypted token vault and authorized token IPC
  preload/                    # narrow typed bridge; no raw IPC exposed
  shared/
    domain/                   # platform-neutral business types and constants
    contracts/                # HTTP validators and desktop bridge contract
  renderer/
    main.tsx                  # secure-auth initialization, mocks, React mount
    app/                      # router, providers, cross-feature handoff, dev demos
    features/
      exam-day/               # sign-in → confirmation → check-in → device check → lecturer opening → exam
      exam-taking/            # questions, timing, answers, autosave, gesture input
      auth/                   # serialized authentication actions and user state
      device-check/           # reducer, controller, camera/audio UI
      a11y-profile/           # text scale, theme and optional read aloud
      proctoring/             # focus and camera event reporting
    api/                      # HTTP execution and API-specific errors
    lib/                      # time, media, gesture and browser infrastructure
    types/                    # renderer-only ports and environment declarations
    shared/                   # reusable synced UI, a11y utilities, strings and tokens
    styles/                   # app CSS entry
    mocks/                    # development MSW backend
    test/                     # jsdom setup
    public/                   # service worker and public assets
```

The diagram's **shared-ui** package lives physically at `src/renderer/shared`. Its four subtrees are synchronized from the web repository; see [UI_SYNC.md](UI_SYNC.md). Keep that physical path and do not edit synchronized components locally. `src/shared` is a separate, process-shared package and is never part of UI synchronization.

## Dependencies and ownership

`@/*` resolves to `src/renderer/*`; `@shared/*` resolves to `src/shared/*` in TypeScript, Electron/Vite and Vitest.

| Package | Allowed application dependencies |
|---|---|
| shared/domain | None; no React, Electron, Node or DOM types |
| shared/contracts | Domain; Zod for HTTP validators |
| main | Main implementation, shared contracts/domain; Electron and Node APIs |
| preload | Shared contracts/domain and Electron bridge primitives |
| renderer/types | Shared domain/contracts; renderer/DOM port types |
| renderer/shared | Its own reusable UI/a11y/strings/tokens |
| renderer/lib | Renderer types, shared UI and process-shared types/contracts |
| renderer/api | Lib, renderer types and process-shared contracts/domain |
| features/auth, device-check, a11y-profile, proctoring | API/lib/types/UI/contracts/domain; own internals |
| features/exam-day | The common renderer layers; auth, device-check and a11y-profile public APIs |
| features/exam-taking | The common renderer layers; proctoring and a11y-profile public APIs |
| renderer/app | Composes feature public APIs, providers and infrastructure |

Feature consumers import `@/features/<name>`; feature implementation uses relative imports into its own internals. The app's `ExamEntryRoute` reads exam-day's public handoff and supplies session/device props to exam-taking; exam-taking does not read exam-day's store. Reducer state and events remain private to their feature. HTTP schemas remain platform-neutral; HTTP requests remain in renderer/api. Renderer-only ports involving `MediaStream` live in renderer/types rather than shared/domain.

## Commands

```powershell
npm ci
npm run dev
npm run dev:kiosk
npm run typecheck
npm test -- --reporter=dot
npm run check:boundaries
node --test scripts/check-boundaries.test.mjs
npm run sync:check
npm run build
npm run dist
npm run test:recovery
```

The Windows build compiles the independent x64 .NET Framework watchdog from `native/demo-watchdog/Watchdog.cs` and packages it outside ASAR under `resources/watchdog`. Windows 11's .NET Framework 4.x compiler is required on the build machine. `npm run test:recovery` launches disposable Electron sessions and takes about six minutes, including a real five-minute lease test. It never applies kiosk restrictions or input hooks.

Automatic kiosk startup (including `--kiosk`) and legacy renderer-driven close blocking remain disabled. Recovery acceptance is recorded in [RECOVERY_ACCEPTANCE.md](RECOVERY_ACCEPTANCE.md). Ticket 03 adds reversible fullscreen/window restrictions immediately before signed admission in the demo profile. See [PROTECTED_ADMISSION_CONTRACT.md](PROTECTED_ADMISSION_CONTRACT.md) for the service/bridge contract, development fixture, Windows measurements and outstanding manual checks. Run `node scripts/verify-recovery.mjs --window-restrictions` to exercise the actual window controls with emergency/watchdog recovery; the global recovery panel retains the verified escape shortcut and immutable demo lease. Production admission fails closed until approved signing/admission dependencies exist.

The boundary checker parses imports, exports, type imports, dynamic imports and require calls; it rejects forbidden dependencies, deep sibling feature imports, unresolved local imports, package cycles and renderer access to Node/Electron. Tests may consume renderer mocks; they still obey process isolation. The scripts' own negative fixtures run through Node's test runner separately from Vitest. There is no lint script.

Existing axe/jsdom tests can emit canvas warnings; those tests do not replace real Electron/NVDA acceptance checks. Windows sandbox restrictions may require running filesystem tests outside the sandbox to verify atomic renames; never weaken the vault's atomic write to work around test-host restrictions.

## Authentication and secure storage

Electron main uses the pinned Electron version's `safeStorage` to encrypt `auth-token.enc` under `app.getPath("userData")`. Reads/writes/clear run in order, and writes use a temporary file plus rename. The bridge exposes only named Promise-based token operations and checks the current main window/frame and renderer URL before accessing the vault. No generic IPC, arbitrary paths or plaintext fallback is exposed.

Renderer startup waits for secure initialization before mounting authenticated screens. The legacy `learnable.auth.token` value is migrated only when the encrypted vault is empty; the legacy copy is removed only after successful persistence, or when the vault already contains the authoritative token. Migration failures remain retryable. Login awaits persistence before publishing user state; logout awaits clearing before resetting the exam-day workflow. Persisted user metadata alone does not authenticate a session.

Browser-only demos require the explicit development flag `VITE_BROWSER_DEMO=true`; they use memory-only tokens and do not persist authentication. Vitest uses the same explicit memory adapter in test mode. Desktop builds fail visibly if secure storage is unavailable. An absolute API root is still required for packaged `file://` runs. The desktop opens no WebSocket; exam-day discovery and entry status are described in `src/renderer/api/testDay.ts`.

## Automatic exam entry

The desktop has one way into an attempt: exam schedule, entry status, attempt. After the local device check, the student waits for the lecturer to open the exam. The exam-day flow polls the schedule's entry status; once it permits admission, main admits the student and the attempt opens automatically. There is no normal Start exam button; the route changes to the live player only after the attempt is acknowledged. Failed or ambiguous admission re-reads entry status before Retry connection can try again. The legacy exam-session routes (`/exam-sessions/...`) remain only for the development fixture's synthetic demo and refuse to send anything when the fixture issuer is not configured; `npm run check:boundaries` fails if an enrollment route, an exam-session route outside `src/renderer/api/exam.ts`, or a WebSocket client appears in production source.

Development mocks now keep opening independent from the scheduled shift time. With MSW and the dev navigation bar enabled, use **Simulate lecturer opening** on the device-check or waiting screen. The control and mock module are excluded from production; `VITE_USE_MSW=false` also hides the control. The `late` and `inProgress` fixtures remain already-open scenarios. Interactive development defaults to the `open` scenario: a checked-in, lecturer-opened exam that is enterable immediately and renews itself when its entry window closes (select others with `?scenario=<name>`; tests keep `one`). Lecturer opening is observed only through entry status.

## Adding a feature

1. Create a named directory under renderer/features and an explicit public `index.ts` with only required exports.
2. Keep synchronous reducers/state/events local; implement asynchronous operations through explicit ports/controllers and colocate their tests.
3. Put genuinely shared business values in shared/domain, transport schemas in shared/contracts, and DOM-specific ports in renderer/types.
4. Compose interactions between features in app or through approved public dependencies; update the boundary checker's approved feature graph deliberately.
5. Preserve route URLs, storage keys, keyboard access, live announcements and the upstream UI-sync workflow. Run typecheck, tests, boundaries, sync integrity and build before review.
