# Tier 1 accessibility suite

Playwright drives the **built Electron app** and checks what NVDA would get: the computed
accessibility tree, axe-core rules, keyboard-only traversal and live-region announcements.
It is Tier 1 of the desktop screen-reader audit plan (`SEP490/Desktop Screen Reader Audit Plan 2026-12-04.md`).
Tier 2 (virtual screen reader in Vitest) and Tier 3 (real NVDA, run locally) are separate.

```powershell
npm run test:a11y        # build with --mode e2e, then run
npm run test:a11y:run    # run again against the existing out/ build
npx playwright show-report audit-output/report
```

It runs alongside an open dev copy of the app: each run uses its own `--user-data-dir`, which
also keeps it away from real secure storage. Don't type or click in the test window while it runs.

## How it works

- **Build:** `.env.e2e` gives the build an `https://api.invalid` API root, so nothing reaches a real
  backend. Only screens that render without a backend are covered (see "Not covered yet").
- **Launch:** `fixtures.ts` starts one app per worker with Playwright's `_electron`. The window is a
  `BaseWindow` with `WebContentsView`s. `app.windows()` returns all of them (page, title bar, and
  resource views opened later), including views with `devTools: false`.
- **Navigation:** the hash router (`goto("/desktop-demos/…")`). The exam-day state machine can redirect
  to `/dang-nhap` while it retries the backend, so `goto` retries until the route holds.
- **Native input hook:** off (`LEARNABLE_DEBUG_NO_INPUT_HOOK=1`). Keys under the real hook are Tier 3.

| File | Checks |
|---|---|
| `a11y/structure.spec.ts` | Per screen: axe (serious/critical fail; moderate/minor recorded), one h1 and no skipped levels, one `main`, duplicate landmarks named, every Tab stop has a role and a name |
| `a11y/keyboard.spec.ts` | Per screen: a full Tab and Shift+Tab cycle, a visible focus indicator on each stop, no trap. Flows F1 sign-in errors, F3 paging, F5 options sheet focus trap and return, F6 submit, F7 editor exit and Ctrl+→ |
| `a11y/live-regions.spec.ts` | Sign-in errors and coding Run results: announced, from a region that existed first, not repeated, right politeness |
| `a11y/variants.spec.ts` | Sign-in, player and coding in the dark, yellow and white themes, 200% text and forced colours: axe contrast, no horizontal overflow |
| `a11y/window.spec.ts` | Title-bar view has no focusable element and is hidden from assistive technology; the window title changes per screen |
| `routes.ts` | The screen list (audit plan §1 ids) |

## Evidence

Everything lands in `audit-output/` (git-ignored; uploaded as a CI artifact):

- `screens/<id>.ax.txt`, `.axe.json`, `.png`: tree outline, axe result and screenshot for every screen, pass or fail
- `keyboard/<id>.tab.txt`: Tab and Shift+Tab order with the problems found
- `variants/<id>.<variant>.axe.txt`, `.png`
- `report/`: the HTML report. A failing test also attaches the AX tree, a screenshot and the focused element.

## Writing tests

- Use `expect.soft` for independent checks, so one run lists every problem on a screen.
- A known finding stays a failing test. Use `test.fail(true, "<reason>")` only when the fix is tracked
  and the test should flip to passing once it lands (see the title-bar test).
- A false positive goes in `REVIEWED_FALSE_POSITIVES` in `lib/axe.ts`, with the reason. Never disable a whole rule.
- Tab walks press Escape before Tab inside CodeMirror (its documented exit), and wait 160 ms per stop
  because focus rings use `transition-all`.

## Not covered yet

- Exam-day steps after sign-in (R3–R8, R14) and the real exam route `/thi/:attemptId` need the mock
  backend over plain HTTP, which only an `electron-vite dev` (serve) build allows. Next step: start
  `electron-vite dev --remoteDebuggingPort` plus `npm run mock:backend`, and attach with `chromium.connectOverCDP`.
- `/schedules/:id/policy` (needs a backend), the lockdown overlays, and IPC-driven focus changes (plan §3.4).
- Native window controls and the real input hook: Tier 3 or a manual check.
