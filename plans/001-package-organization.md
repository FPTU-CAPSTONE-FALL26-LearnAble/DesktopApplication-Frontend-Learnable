# Plan 001: Organize the desktop application around the package diagram

> Executor: read this entire plan before changing code. Execute phases in order, verify each phase, and update `plans/README.md`. This is a reorganization with a separately reviewable secure-storage implementation, not a UI redesign.
>
> Drift check: `git diff --stat 80c0d97..HEAD -- src scripts package.json package-lock.json tsconfig.json tsconfig.node.json tsconfig.web.json electron.vite.config.ts vitest.config.ts components.json UI_SYNC.md .ui-sync.json`.
> Also inspect `git status --short` and `git diff`: this plan was written against a dirty working tree. HEAD alone does not capture the inspected state. Preserve all existing edits; never reset or resync over them.

## Status and intent

- Priority: P1; effort: L; risk: medium overall, high for authentication persistence.
- Category: architecture / migration. Depends on: none.
- Planned at: `80c0d97`, 2026-10-30, including current working-tree changes.
- Execution update (2026-10-30): implementation and automated/runtime review completed in `D:/Study/2026_Fall/SEP490/.worktrees/learnable-packages`; full manual acceptance is pending. See `plans/001-review.md` in the original checkout for evidence and the approved preload-output deviation.
- User request: create an organization plan for `DesktopApplication-Frontend-Learnable` based on the supplied **Learnable Desktop Application Package Diagram**.
- Interpret diagram packages as ownership and dependency boundaries inside the existing Electron/Vite project. Do not introduce npm workspaces or independently published packages.
- Preserve route URLs, API payloads, state-machine behavior, accessibility, demo routes, local answer recovery, and Electron security settings.

## Current state and evidence

| Location | Observed responsibility / mismatch |
|---|---|
| `src/main/index.ts` | Electron startup, BrowserWindow, permissions, kiosk, navigation and lifecycle are in one file. |
| `src/main/ipc.ts:8` | Exports IPC channel constants, but preload uses its own string literals. |
| `src/preload/index.ts:19`, `src/renderer/types/learnable-api.d.ts:2` | Bridge API shape is defined twice; no `src/shared` exists. |
| `src/renderer/features/test-day` | Existing exam-day orchestration, reducer/controller, routes and runtime. |
| `src/renderer/features/exam/routes/ExamRoute.tsx:12` | Exam reads test-day store and imports its `DeviceResult`, coupling feature internals. |
| `src/renderer/features/exam/hooks/useProctoring.ts` | Proctoring capability exists inside exam instead of its own feature. |
| `src/renderer/features/a11y-settings`, `src/renderer/lib/a11y` | Accessibility profile UI and implementation are split across ownership boundaries. |
| `src/renderer/api/{auth,exam,testDay}.ts` | HTTP execution, Zod schemas and reusable business types coexist. |
| `src/renderer/lib/media/{audioOutputs,cameraProbe,virtualCameraBlocklist}.ts` | Infrastructure imports device-check feature types. |
| `src/renderer/lib/realtime/index.ts` | Imports API and creates concrete enrollment-events service; lower layer performs composition. |
| `src/renderer/lib/auth/tokenStore.ts:14` | Synchronous token interface currently uses localStorage; secure storage is only described in a comment. |
| `UI_SYNC.md`, `scripts/sync-ui.mjs` | Four subtrees under renderer/shared are copied from web; sync deletes/replaces the destination root. |

Current examples to preserve:

```ts
// src/main/ipc.ts
export const IPC = {
  examStarted: "exam:started",
  examSubmitted: "exam:submitted",
  cameraState: "camera:state",
} as const;

// src/renderer/lib/auth/tokenStore.ts
export interface TokenStore {
  get(): string | null;
  set(token: string): void;
  clear(): void;
}

// src/renderer/features/test-day/runtime.ts
export const realTestDayPorts: TestDayPorts = {
  api: { listTodayEnrollments, getEnrollmentStatus, reportDeviceCheck, startEnrollment, isNotStartable },
  events: enrollmentEvents,
  clock: serverClock,
};
```

Follow the existing separation of synchronous reducers and asynchronous controllers, explicit ports/fakes, colocated Vitest tests, double-quoted imports, and named exports. Keep state-machine `Context`, `Event`, `Step`, initial state, and reducer implementation local to the owning feature.

There is no root README, root AGENTS.md, lint script, or checked-in CI workflow in this checkout. Docs found include `UI_SYNC.md`, `TYPOGRAPHY.md`, and wireframe images. This is a focused architecture review; dependencies, backend correctness, performance and full security were not audited.

## Target layout

```text
src/
  main/
    index.ts                       # entry: compose startup and registration
    desktop-shell/
      window.ts                    # window creation and navigation policy
      permissions.ts               # existing permission policy
      lifecycle.ts                 # single-instance / application lifecycle
      ipc.ts                       # exam lifecycle and camera handlers
    secure-storage/
      tokenVault.ts                # encrypted persistence, phase 5
      ipc.ts                       # narrow token handlers, phase 5
  preload/
    index.ts                       # expose only typed named methods
  shared/                          # shared ACROSS Electron processes
    domain/
      auth.ts
      exam.ts
      enrollment.ts
      devices.ts
      proctoring.ts
      accessibility.ts
    contracts/
      desktop-api.ts               # LearnableApi and IPC names
      auth.ts                      # HTTP schemas / transport shapes
      exam.ts
      exam-day.ts
      proctoring.ts
      gesture.ts
  renderer/
    main.tsx                       # bootstrap remains compatible with index.html
    app/
      router.tsx
      providers.tsx
      routes/ExamEntryRoute.tsx     # compose exam-day state with exam-taking
      dev/                         # DevNavBar, demos and their fixtures/assets
    features/
      exam-day/                    # current test-day
      exam-taking/                 # current exam, except proctoring
      auth/
      device-check/
      a11y-profile/                # current a11y-settings + profile implementation
      proctoring/
    api/                           # fetch execution, HTTP errors, API functions
    lib/                           # browser services, time, media, autosave, gesture
    types/                         # renderer ports, environment declarations
    shared/                        # diagram's logical shared-ui package
      ui/
      a11y/
      tokens/
      strings/
    styles/
    mocks/
    test/
    public/
```

Each feature gets a small explicit `index.ts` public API. Feature internals use relative imports; consumers use public entry points. Do not export every file or create a single global barrel.

**Deliberate physical-path exception:** retain `renderer/shared/{ui,a11y,tokens,strings}` as the diagram's `shared-ui` boundary. Renaming to `shared-ui/` is cosmetic and would require changing sync tooling, generated imports, Tailwind imports and shadcn configuration. This plan aligns ownership without that disruption. Process-shared `src/shared` is a different boundary and must never be included in UI sync. Do not move synced exam presentation components into exam-taking; they are reusable UI with existing upstream ownership. Keep their presentation types local.

## Ownership and dependency rules

Arrows below mean source imports destination; IPC is runtime communication, not an import of main into renderer.

| Package | Allowed dependencies / responsibility |
|---|---|
| shared/domain | Pure platform-neutral business types/constants; no Electron, Node, React, DOM, storage or feature imports. |
| shared/contracts | Domain plus Zod for HTTP validation and typed serializable transport contracts; no API client or process implementation imports. Keep desktop-api.ts free of Zod runtime imports. |
| main | Electron/Node, own packages, contracts/domain; never renderer. Shell composes vault registration after app readiness. |
| preload | Electron bridge primitives, contracts/domain; never main implementation or renderer. |
| renderer/types | Renderer-only ports/environment types; may reference DOM types and shared types; no feature implementation imports. |
| renderer/lib | Browser infrastructure, renderer types, shared types/contracts and shared UI utilities; no features/app or api imports after extracting realtime composition. |
| renderer/api | HTTP requests, shared contracts/domain, lib infrastructure; no feature stores or app imports. |
| renderer/shared | Reusable UI/a11y/strings/tokens; preserve upstream dependency conventions; no application features, api or Electron imports. |
| renderer/styles | CSS entry and imported UI tokens; applied by bootstrap. |
| features/auth | Authentication actions and user state; api, lib and shared types; never exam-day. |
| features/device-check | Device reducer/controller/UI; lib media ports; never exam-day. |
| features/a11y-profile | Settings UI, store and profile lifecycle; shared accessibility types/UI; never exam-day/exam-taking. |
| features/proctoring | Focus/camera event reporting; api/lib/shared; never exam-taking. |
| features/exam-day | Workflow; may use auth, device-check and a11y-profile public APIs; never exam-taking internals. |
| features/exam-taking | Answering/timing/autosave/gesture orchestration; may use proctoring and a11y-profile public APIs; never exam-day store. |
| renderer/app | Routes/providers/composition, feature public APIs, api/lib/UI/styles. Owns cross-feature handoff. |

`renderer/types` is not a second domain directory. Move `DeviceInfo`, device error reasons, serializable device outcomes and `DeviceResult` into shared/domain/devices.ts when reused. Move `Ports`/camera and audio port definitions into renderer/types/device-ports.ts because `MediaStream` is renderer-specific. Preserve the distinction between selected-device results and the full exam-day report; do not merge different shapes just because names resemble each other.

Business types such as `User`, `ExamSession`, `ExamQuestion`, enrollment statuses and profile settings belong to domain. Zod validators and request/response envelopes belong to contracts. Keep existing runtime validation constraints exactly; use type annotations or compile-time compatibility checks so domain and schema shapes cannot silently diverge. Feature reducer state does not become globally shared.

## Commands and observed baseline

Run from the repository root. Use the existing npm lockfile. Dependencies are already installed; if missing, use `npm ci` with required network approval.

| Purpose | Command | Expected |
|---|---|---|
| Tests | `npm test -- --reporter=dot` | Exit 0. Observed 28 files, 212 tests passing. |
| Renderer check without build-info writes | `.\node_modules\.bin\tsc.cmd -p tsconfig.web.json --composite false --incremental false` | Exit 0; observed passing. |
| Node check without build-info writes | `.\node_modules\.bin\tsc.cmd -p tsconfig.node.json --composite false --incremental false` | Exit 0; observed passing. |
| Normal project check | `npm run typecheck` | Exit 0; uses `tsc -b`, writes ignored build info; run during implementation. |
| UI integrity | `npm run sync:check` | Exit 0; observed matching manifest. Does not prove latest upstream synchronization. |
| Bundling | `npm run build` | Exit 0 and existing out/main, out/preload, out/renderer entry paths retained; not run for this plan. |
| Desktop smoke | `npm run dev` / `npm run dev:kiosk` | Manual Electron checks listed below; not run for this plan. |

Existing axe tests log jsdom's unimplemented canvas getContext warnings. Passing tests do not establish real-browser color contrast or replace NVDA checks. Do not expand this refactor into warning cleanup.

## Scope and workflow

Allowed implementation areas: `src/main`, `src/preload`, `src/shared` (new), renderer app/features/api/lib/types and their tests; TypeScript/Vite/Vitest config; `scripts/check-boundaries.mjs` and its test (new); package scripts; root architecture README; this plan/index. Existing renderer/shared is read-only for this migration. Leave UI sync script/manifest, components.json, styles, generated service worker, wireframes, typography and builder config unchanged unless a concrete migration failure proves an additional change necessary and it is reviewed first.

Do not edit the sibling web repo. Do not implement new exam question formats, change backend contracts, alter routes/storage keys, or replace state-management libraries. Secure token storage changes are confined to phase 5.

Use a dedicated local branch if requested by the operator; do not commit, push or open a PR without authorization. Suggested review units mirror the phases, with existing style such as `refactor(exam-day): align feature package boundary`.

## Phase 1 — Establish shared foundations and remove upward dependencies

1. Record initial status and test results, preserving existing dirty-file edits. Do not run sync:ui: it replaces renderer/shared.
2. Create domain/contracts files and extract existing schemas/types from api/auth.ts, api/exam.ts, api/testDay.ts, api/proctoring.ts and api/gesture.ts. Keep API function names, endpoint paths and parsing unchanged. Add temporary explicit re-exports from the old API files while callers migrate; remove those compatibility re-exports in phase 6.
3. Extract serializable device types and renderer device ports from device-check/machine/types.ts. Update lib/media consumers so none import feature types. Keep existing reducer-local state/events where they are.
4. Move concrete enrollment-events construction from lib/realtime/index.ts into test-day/runtime.ts (later exam-day/runtime.ts). Keep createEnrollmentEvents and socket connector in lib; import enrollment status types from shared/domain. Inject getEnrollmentStatus as today. api/testDay.ts may continue using lib/time; lib must not import api in return.
5. Introduce `@shared/*` for `src/shared/*` in root/web/node TypeScript path mappings and renderer/main/preload Vite resolution as needed; add it to Vitest too. Explicitly include src/shared in both composite TypeScript projects to avoid TS6307. Keep renderer `@/*` alias unchanged. Verify bundled preload remains sandbox-compatible; if it emits unsupported local runtime chunks, keep bridge constants bundled or use type-only contracts until configuration is corrected.

Verify: both no-write TypeScript commands, `npm test -- --reporter=dot`, `npm run sync:check`, and `npm run build` pass. `rg -n '@/features/' src/renderer/lib` and `rg -n '@/api/' src/renderer/lib` produce no matches (rg exit 1 means clean). Add schema compatibility checks; do not duplicate all existing schema tests.

## Phase 2 — Create feature boundaries and decouple the exam handoff

1. Rename test-day → exam-day, exam → exam-taking, and a11y-settings → a11y-profile using tracked moves; move tests with source. Preserve exported symbol names initially (`TestDayGuard`, `testDayController`, `ExamRoute`) and all route URLs, query keys, translation keys, localStorage keys and IndexedDB names. Update imports, vi.mock strings and fixtures in the same phase.
2. Add explicit feature public APIs. Device-check exports the hook, port types, EmbeddedContext and PhaseContent currently consumed by DevicesRoute. Extract PhaseContent into a component module if needed so consumers do not import a route's internal helper. Auth exports user/auth actions; exam-day exports its guard/paths/routes and a narrow handoff selector/hook.
3. Create app/routes/ExamEntryRoute.tsx. Move the exam-day store selection from ExamRoute into this adapter; pass known session and device result to the exam-taking route through explicit props using shared/domain types. Keep session-id lookup/fetch and crash-resume behavior intact. In router.tsx, compose this adapter under the existing guard. Do not create a reverse exam-day → exam-taking import.
4. Move useProctoring into features/proctoring/hooks. Export a camera-event reporting function from proctoring so useGestureInput does not call the proctoring HTTP API directly. Keep gesture recognition/selection behavior owned by exam-taking and the recognition engine in lib/gesture; proctoring owns reporting, not answer navigation. Preserve cleanup and best-effort error handling.
5. Move lib/a11y/a11ySettings.ts and readAloud.ts (and the settings test) under a11y-profile store/services. Move only platform-neutral settings types/constants to shared/domain/accessibility.ts. Providers imports lifecycle functions through a11y-profile's public API; settings UI uses local imports. Preserve `learnable.a11y`, default readAloud=false, text scales and NVDA behavior. Do not change synced shared/a11y.
6. Keep SignInRoute's exam-day shell/orchestration in exam-day. Extract login-and-save-user into auth's public action/hook; exam-day calls that action then its own controller. Auth must not call exam-day's controller. Preserve the current form text, layout, errors, focus and password clearing.
7. Move features/demo to app/dev/demos with fixtures/assets/tests; move DevNavBar and its test to app/dev. Preserve demo URLs and existing development flags; do not introduce new production gating in this migration.

Verify: both TypeScript checks, all tests and build pass. Search `rg -n '@/features/(test-day|exam/|a11y-settings|demo)' src` → no matches. Search exam-taking for exam-day imports → none. Search lib for feature imports → none. Run sync:check → pass. Adapt ExamRoute.test.tsx to pass handoff props; add app/routes/ExamEntryRoute.test.tsx for matching session, mismatched session and absent stored session so fetch/resume paths remain covered.

## Phase 3 — Extract desktop-shell and unify the bridge contract

**Reviewed implementation deviation:** the actual Electron probe found that the planned `.mjs` preload was emitted as ESM and could not load in the sandbox. The implementation explicitly bundles preload as CommonJS `out/preload/index.cjs` and updates the window's preload path. Keep this corrected path in preference to the earlier instruction to retain `.mjs`; never disable sandboxing to retain an incompatible format.

1. Move existing main/index.ts behavior into desktop-shell/window.ts, permissions.ts and lifecycle.ts. Keep index.ts as composition and retain the existing output entry paths and preload path. Move main/ipc.ts to desktop-shell/ipc.ts.
2. Move the three existing channel names and LearnableApi signature into shared/contracts/desktop-api.ts. Main and preload import identical names; preload implementation must satisfy LearnableApi. Renderer declaration imports that type and declares Window inside `declare global` (the import makes the .d.ts a module). Keep window.learnable optional for jsdom and browser demos.
3. Register handlers once; preserve single-instance focus, close blocking while an exam runs, examSubmitted unlock, camera notifications, navigation restrictions and permissions. Preserve contextIsolation=true, nodeIntegration=false, sandbox=true and packaged devTools=false.
4. Add main handler tests with mocked Electron and preload tests with mocked contextBridge/ipcRenderer. Override the Vitest environment to node for main/preload tests; existing renderer tests remain jsdom. Shared contracts must not import Electron runtime.

Verify: TypeScript, tests, build and UI integrity pass. New tests assert exact channel forwarding and payload, close prevention during exam and release after submission, single registration, and no raw ipcRenderer exposed. Smoke `npm run dev` and `npm run dev:kiosk`: app loads, media permission behavior retained, active-exam close blocked and submitted-exam close allowed. Packaged file/hash routing must be checked before release.

## Phase 4 — Enforce boundaries and document ownership

1. Add scripts/check-boundaries.mjs using the installed TypeScript parser (no new dependency needed). Resolve static imports, re-exports, type imports, string-literal dynamic imports and relative paths, plus both aliases. Normalize Windows paths. Enforce the table above, feature public entry points and cycles between first-party packages; allow feature-internal relative imports and app composition. Tests may import their own feature internals and test fakes; they must not bypass process isolation. Do not apply internal style restrictions to the upstream-synced UI tree, but reject its outgoing imports into application/process implementation packages.
2. Add `check:boundaries` script. Add fixtures in scripts/check-boundaries.test.mjs for forbidden relative/aliased imports, type-only upward dependencies, deep sibling feature imports, legal same-feature imports, cycle detection and nonliteral dynamic import diagnostics. Run with `node --test scripts/check-boundaries.test.mjs`. The checker must fail with file and rule details, not silently skip unresolved first-party paths.
3. Add root README with target tree, logical shared-ui exception, package dependency table, exact commands and feature addition checklist. Reference UI_SYNC.md. Do not invent a lint command.

Verify: `npm run check:boundaries` and `node --test scripts/check-boundaries.test.mjs` exit 0; negative fixture tests prove invalid graphs fail. TypeScript/tests/build/sync:check still pass. A production dependency cycle is not an acceptable allowlist entry.

## Phase 5 — Implement secure-storage as a separate behavior change

This phase completes the diagram's secure-storage package. Do not label the reorganization fully implemented while this package remains an empty placeholder. Review independently from path moves.

1. Implement main/secure-storage/tokenVault.ts using Electron safeStorage after app readiness and encrypted data in app.getPath('userData'). Do not log tokens or persist plaintext. Handle missing file as signed out; fail explicitly on encryption unavailable, corrupt ciphertext, write failure or decrypt failure; never silently fall back to localStorage.
2. Add narrow read/write/clear Promise-based bridge methods and channel names to desktop-api.ts; register ipcMain.handle implementations in secure-storage/ipc.ts. Validate payloads at runtime, constrain length/type and authorize the sender as the app's current trusted main window/frame. No caller-selected file paths or generic IPC invocation. Keep only a memory implementation for explicit browser demo/test mode.
3. Change renderer tokenStore get/set/clear to Promise-returning methods. Update HTTP client and browserSocket connector to await token retrieval. Use the connector's existing asynchronous flow or adapt it explicitly; never put a Promise into a URL/header. Update login to await persistence before setting authenticated user / advancing the workflow. Make logout and signOutAll await clear before completing signout; callers handle failure visibly. Update tests and mocks together. Inspect all tokenStore/isAuthenticated consumers with rg; don't assume editing one adapter suffices.
4. Complete startup token initialization before mounting guarded/authenticated content. Preserve crash-resume data and avoid requests during unresolved auth initialization. Treat persisted Zustand user metadata as display state, not proof of authentication.
5. Migrate existing `learnable.auth.token` once: only transfer a legacy token when the secure vault is empty; await successful secure persistence before removing the legacy value. If the vault already has a token, retain it and remove the obsolete legacy copy. A failed write leaves migration retryable and prevents sign-in completion. No token values in diagnostics.

Verify: all standard checks plus tests for encrypted read/write/clear, restart round-trip, encryption unavailable/corrupt file/write failure, sender/payload rejection, successful/failed/repeated legacy migration, awaited login/logout, HTTP Authorization header and socket URL construction. Mock safeStorage/filesystem for unit tests; use a node Vitest environment. Perform actual Windows Electron restart/login/logout smoke checks; safeStorage behavior cannot be established by jsdom. Check no tokenStore production localStorage access remains except one-time migration and explicit demo/test adapters.

## Phase 6 — Remove compatibility paths and accept the migration

1. Remove temporary re-exports and old directories after every consumer has migrated, including vi.mock targets. API functions may re-export intentional transport types only when documented; business-type consumers import domain directly. Confirm the global LearnableApi duplicate and repeated channel literals are gone.
2. Run `npm run typecheck`, `npm test -- --reporter=dot`, `npm run build`, `npm run sync:check`, `npm run check:boundaries`, and `node --test scripts/check-boundaries.test.mjs`; all exit 0. Existing 212 tests remain represented; file counts may change as suites move and new tests are added.
3. Smoke the flow: sign-in → confirm exam → wait for check-in → device checks → wait/start → answer/autosave → submit, plus refresh/crash resume, no-camera keyboard fallback and demo routes. Verify selected camera is passed through, no duplicate proctoring listeners, keyboard navigation works, and profile preferences survive restart. Check NVDA announcements/read-aloud defaults and text scale behavior manually.
4. Review `git diff --stat` and status against the initial dirty-file list: no unrelated visual changes, no lost edits, no sibling repository changes, no generated output staged. Update plan status only after phase 5 and manual acceptance evidence are complete.

## Done criteria

- [x] Target ownership exists with all six diagram features, desktop-shell, secure-storage, domain and contracts in the isolated worktree.
- [x] Old test-day/exam/a11y-settings/demo paths removed; route strings and storage keys retained.
- [x] No lower-layer imports into features; exam-taking does not read exam-day's store.
- [x] Public feature APIs and app handoff adapter exist; dependency checks pass.
- [x] One bridge interface and one set of channel names serve main/preload/renderer.
- [x] Encrypted token persistence works across actual Electron restart; async consumers and legacy migration are tested.
- [x] All automated verification commands exit 0; actual Windows Electron core runtime probes pass.
- [ ] Full interactive exam/device, real media, packaged release and NVDA acceptance evidence recorded.
- [x] Synced UI remains byte-for-byte unchanged by this migration and sync:check passes.
- [x] README and plan index match the final structure; existing user edits preserved.

## STOP conditions and maintenance

Stop and report if source drift changes the feature contract, preserving an existing edit conflicts with the migration, a required change touches synced UI/upstream, backend payload changes are needed, preload cannot remain sandbox-compatible, or a verification failure persists after two focused attempts. Do not resolve these by weakening security, removing tests, rewriting the sync manifest or expanding scope silently.

Future UI changes continue through the upstream sync workflow. Future cross-feature business values go to domain only when they have a real consumer; renderer-only ports stay in renderer/types. Contract changes must update validators, bridge implementation and consumer tests together. Review secure-storage errors and initialization ordering whenever auth/realtime startup changes.
