# Testing

## Before every review

```powershell
npm run check
```

This runs the typecheck (`tsc -b`), the boundary check and the full Vitest suite. The pre-commit hook runs the first two. Also run these when they apply:

| When you changed… | Run |
|---|---|
| `scripts/check-boundaries.mjs` | `node --test scripts/check-boundaries.test.mjs` |
| Anything under `src/renderer/shared` | `npm run sync:check` (and sync from the web repo instead) |
| An API adapter or wire schema | `npm run test:contract:<name>` (see [backend-integration.md](backend-integration.md#contract-tests)) |
| Recovery, the lease or the watchdog | `npm run test:recovery` (real Electron sessions, about six minutes) |
| Anything you're about to package | `npm run build`, then `npm run test:package-trust` |

## Layout

- **Location.** Tests sit next to the code as `*.test.ts(x)`. Vitest runs all of `src/**/*.test.{ts,tsx}` in jsdom. Main-process tests opt into Node with `// @vitest-environment node` on their first line.
- **Contract tests.** `*.contract.test.ts` files and anything that reads `__*_PROVIDER_CASES__` consume the backend's provider exports. By default these come from the checked-in `src/renderer/test/contracts/*.provider.json` files. The `LEARNABLE_*_CONTRACT_CASES` variables point them at a fresh export instead.
- **Real-process tests.** `*.real.test.ts` files start real child processes (the companion). They are part of the normal suite but need Windows.
- **Accessibility.** Accessibility checks use `src/renderer/shared/ui/testing` (axe). Passing jsdom and axe tests do not prove what a screen reader says; that is listed in [manual-acceptance.md](manual-acceptance.md).

## Testing lockdown code

`src/main/lockdown/test-bridge.ts` builds a real lockdown, pre-flight and recovery coordinator and registers their real IPC handlers. Only the OS controls and the backend are faked:

```ts
const handlers = vi.hoisted(() => new Map<string, (e: IpcMainInvokeEvent, ...args: unknown[]) => unknown>());
vi.mock("electron", () => ({ ipcMain: { handle: (n, h) => handlers.set(n, h), on() {} } }));
import { createBridge } from "./test-bridge";

const b = await createBridge(handlers, { required: ["input-restrictions"] });
await b.enter();                  // arms, admits the default attempt, goes Active
expect(await b.state()).toMatchObject({ phase: "Active" });
```

- **Entry path.** The bridge always enters through the real schedule path, with the fixed IDs `scheduleIdentity` and `attemptId`.
- **Changing the policy.** Pass `required`, `navigation`, `clipboard`, `forbiddenApplications` or `approvedAssistiveTools`. They reach the policy through the main-only `rules` port, the same seam an institution would use.
- **Scripting the backend.** Pass `admission: admissionSource({ admit, attempt, receipt })`, using `admittedAttempt({ deadline, status, … })` for responses. To see the `Admitting` phase, make `admit` wait on a promise you resolve later. Pass `schedule: { identity, admission }` to use your own IDs; the bridge then also uses the default local policy instead of the permissive test rules.
- **Faking native parts.** Pass `processes`, `input`, `vm` or `surfaces` to fake the companion and surface controls. Pass `acquireFails` or `recoveryFails` to make arming fail.
- **Controlling time.** Use `setNow` and `skewWall` for main's clocks, and `vi.useFakeTimers()` with `advanceTimersByTimeAsync` for its timers (polling, the 30 s grace, the 15 s admission bound). `signals.fail()` and `signals.focus()` drive the window controls.

Polling observers in tests use short real intervals. When you wait for one to notice something, wait generously: Windows timers tick at about 15 ms, so 30 ms is not enough to see three missed probes.

## Mocks

- Unit tests stub `fetch` or the API module directly.
- Interactive development uses the mock backend (`npm run mock:backend`).
- There is no in-browser MSW mock any more.
