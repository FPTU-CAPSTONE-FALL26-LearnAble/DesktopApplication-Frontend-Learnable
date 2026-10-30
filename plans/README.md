# Implementation plans

Created 2026-10-30 using the improve skill. This is the user-requested package-diagram organization plan, based on commit `80c0d97` and existing working-tree edits. Implementation is isolated from the original checkout.

| Plan | Priority | Effort | Status |
|---|---|---|---|
| [001 — Organize packages](001-package-organization.md) | P1 | L | IN PROGRESS — implementation reviewed; manual acceptance pending |

Executor worktree: `D:/Study/2026_Fall/SEP490/.worktrees/learnable-packages` (detached at `80c0d97`). Existing modified tracked files were copied verbatim as the baseline. No merge, commit or push is authorized; the original checkout source remains untouched. The reviewer maintains this index and independently verifies executor changes.

Implementation and review completed on 2026-10-30: all six phases' code is present. Final independent verification: 39 Vitest files / 243 tests, 9 Node boundary fixtures, boundary CLI (215 source files), TypeScript, production build, UI sync integrity and whitespace checks pass. Actual isolated Windows Electron probes pass for file-based renderer startup, the bridge, safeStorage ciphertext, restart persistence, clearing, active-exam close prevention and closing after submission. See [review evidence](001-review.md).

Remaining acceptance: full interactive exam/device flow, real camera/audio behavior, NVDA/read-aloud verification and packaged-release behavior. These were not claimed complete, so the plan stays IN PROGRESS. Implementation has not been integrated into the original checkout.

Runtime-discovered correction: preload output must be CommonJS `out/preload/index.cjs`, replacing the planned `.mjs` output. Sandbox and context isolation remain enabled; the original ESM preload failed the real Electron probe.

Execute the six phases in order: shared foundations → feature boundaries → desktop shell/bridge → boundary enforcement → secure storage → final acceptance. Secure storage is a separately reviewed behavior change; all other phases preserve existing behavior.

Observed baseline: 28 test files / 212 tests pass, both no-write TypeScript checks pass, UI sync integrity passes. Build and interactive Electron/NVDA verification were not run during planning. Existing jsdom canvas warnings remain.

Considered and rejected: physically renaming renderer/shared to shared-ui adds sync/configuration churn without improving ownership; retain it as the diagram's logical shared-ui package. npm workspace conversion and moving upstream-synced exam presentation into a feature are outside the requested architectural reorganization.
