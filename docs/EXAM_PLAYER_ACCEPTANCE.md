# Rich exam player — Phase 5 acceptance record

Date: 2026-10-31. Branch: `feat/test-day-flow`.

**Status: automated regression complete; native release acceptance remains open.**

## Verified checks

| Check | Result | Evidence |
| --- | --- | --- |
| Desktop Vitest | 47 files, 340 tests passed, no failures/skips | Workspace `artifacts/phase5-desktop-tests.json` |
| Web Vitest | 34 files, 172 tests passed, no failures/skips | `artifacts/phase5-web-tests.json` |
| Desktop TypeScript | Passed | `npm run typecheck` |
| Package boundaries | Passed, 233 source files | `npm run check:boundaries` |
| Boundary fixtures | 9 passed | `node --test scripts/check-boundaries.test.mjs` |
| Shared UI integrity | Passed | `npm run sync:check`; `.ui-sync.json` |
| Desktop / web production builds | Passed | `artifacts/phase5-desktop-build.log`, `phase5-web-build.log` |
| Whitespace | Passed in both repos | `git diff --check` |
| Web lint | Failed: 672 errors, 1 warning | `artifacts/phase5-web-lint.log`; preceding baseline was 673 errors, 1 warning |
| Web color check | Failed in existing auth/demo/style files | `artifacts/phase5-web-ui-check.log` |
| Web contrast script | Failed: expects missing legacy token names | `artifacts/phase5-web-contrast.log` |
| Windows unpacked package | Passed: `electron-builder --dir --publish never` | `release/win-unpacked/LearnAble.exe`; `artifacts/phase5-packaging.log` |
| Packaged startup | Passed: kiosk sign-in rendered from `file://...app.asar/out/renderer/index.html` with no dev navigation/feedback controls | `artifacts/phase5-packaged-startup.png`, `phase5-packaged-startup-ax.txt` |

The shared layout/keyboard fixes are canonical web changes synchronized into desktop. No unrelated auth/demo/style changes were reverted. Repository-wide web checks are not green. Axe/jsdom emits its existing unsupported canvas warning and cannot validate visual contrast or actual screen-reader speech.

## Integration and accessibility coverage

- `features/exam-taking/routes/ExamRoute.integration.test.tsx` exercises the real queue, hooks, submission controller and IndexedDB transaction implementation with fake-indexeddb. HTTP is mocked; these are not production backend tests. It verifies old-save/new-edit ordering through the UI, the last edit before POST, durable offline edits across remount, locked pending submissions after reload, a lost POST response, authoritative receipt recovery and no duplicate submission.
- `routes/ExamRoute.test.tsx` verifies the live candidate/session presentation, keyboard-only question entry and selection, focus after asynchronous recovery, filter/flag preservation, modal/settings focus restoration, confirmation cancellation, expiry during Options and confirmation, camera handoff/late startup cleanup, retry/error screens, save-before-unlock and receipt exit. Queue ports and physical recognizer are replaced in this focused route suite.
- `hooks/useExamTimer.test.ts` verifies that ordinary ticks are silent, warnings occur once per threshold, expiry runs once using the latest callback and negative visible time is clamped to zero.
- Existing adapter, storage, queue/controller and shared-player tests cover stable option IDs, duplicate labels, invalid/unsupported data, clearing only where the host can save it, revision acknowledgement races, local failure recovery, scoped attempts and interaction locks.
- Shared keyboard tests use a normal released arrow press; selection must not depend on holding the key down. They cover exactly one stable-ID change, disabled options, wrapping, Home/End and modifier shortcuts.

## Native Electron evidence

Observed the current checkout's development Electron window on `http://localhost:5173`. Opened its public `/thi-thu` player demo and verified Contents → Question, Tab into the radio group, short Down selection, the Answered footer and Review showing 17 unattempted of 18 questions. The demo's placeholder identity and extra question types are expected; this does not enable those types in live exams.

A short arrow press initially moved focus without changing the answer. After the single-choice fix, the same native input selected Database index, announced the selection and marked Question 1 Answered. Evidence: workspace `artifacts/phase5-electron-player.png` and `phase5-electron-player-ax.txt`. Visual/UI Automation evidence is not NVDA speech acceptance.

Phase 4 separately verified the live route in a browser against development mocks, including 60 questions, 200% text, persisted answer/flag/navigation and acknowledged submission/sign-out. Its screenshots remain in `artifacts/phase4-*`; those are not packaged-app evidence.

Built the Windows x64 unpacked app, launched it with an isolated test profile, and observed its packaged `file://` sign-in screen in kiosk mode. The preload/bootstrap reached sign-in without a secure-storage initialization error, and development toolbars were absent. Closed only this acceptance window afterwards. This establishes packaged startup, not successful backend sign-in, full kiosk enforcement, certificate verification or an exam round trip. No installer or production publication was performed.

## Remaining manual release acceptance

Use an examiner-controlled test account/session and an agreed test backend. Record app build/hash, backend version, Windows/NVDA versions, device IDs, network conditions, screenshots/speech notes and pass/fail for every row. Retain local attempt data when investigating failures.

| Scenario | Procedure and expected result | Current evidence / open gate |
| --- | --- | --- |
| Live native entry | Sign in, confirm/check in, complete device checks and start. Contents receives focus; candidate/session/deadline are real. | Live route automated + earlier browser mocks; full native flow pending |
| Keyboard/NVDA | Navigate Contents and filters, enter questions, select with arrows/Space, flag, return to filtered Contents, Review, cancel confirmation. Focus and spoken labels/counts remain meaningful. | Native shared-player keyboard smoke passed; NVDA speech pending |
| Large text / appearance | Repeat at 100/150/200%, Light/Dark and the supported Windows contrast configuration. Verify visible focus, labels, scroll reachability and no clipping with 60+ questions. Do not treat Light/Dark as a certified high-contrast mode. | Browser 200% layout previously checked; native/NVDA contrast pending |
| Clear answer | On a saved single-choice question, Tab to Reset answer and press Enter. NVDA says "Selection cleared"; the question shows Unattempted in Contents and Review; after reconnecting, the exam service holds an empty selection. | Keyboard, announcement call and saved empty selection automated; NVDA speech and backend round trip pending |
| Save announcements | Listen through ordinary ticks and time warnings. No per-second speech; save/network failures are announced and have visible recovery text. | Automated timer/queue coverage; actual speech pending |
| Camera enabled/disabled | Run with a checked camera, toggle gestures, use keyboard in parallel, open overlays, submit/exit and verify capture stops. Repeat without a camera and with model loading failure. | Recognizer/lifecycle mocks passed; physical camera and model inference pending |
| Network/reload | Edit offline, reload/recover, reconnect and verify the exact stable selection reaches the backend. Do not show Saved before acknowledgement. | Integrated IndexedDB/queue tests passed; native/backend run pending |
| Expiry overlays | Hide the timer; expire during Options, settings and confirmation. Overlays close, edits stay locked; failed saves remain pending until recovery. | Options/confirmation and hidden timer automated; native run pending |
| Ambiguous submission | Drop the POST response after backend finalization, reload and verify original receipt without another finalization. Never reopen editable. Repeat with unknown server status: remain locked and offer status retry. | Controller/integrated tests passed; backend idempotency/status agreement pending |
| Packaged deployment | Start the packaged app against the deployment backend, test secure sign-in, an absolute API URL, local MediaPipe assets, kiosk/IPC lifecycle and receipt recovery. | Unpacked build and kiosk sign-in startup passed; backend exam round trip pending |

NVDA was not found in the app inventory or at `C:/Program Files/NVDA/nvda.exe` / `C:/Program Files (x86)/NVDA/nvda.exe`. No NVDA installation, OS contrast/privacy changes, camera permission acceptance or real authentication was automated. The [computer-use skill](C:/Users/Lenovo/.codex/plugins/cache/openai-bundled/computer-use/26.1027.30824/skills/computer-use/SKILL.md) requires its [Windows guidance](C:/Users/Lenovo/.codex/plugins/cache/openai-bundled/computer-use/26.1027.30824/docs/guidance.md), which says “Do not automate user authentication dialogs” and “Do not act on security or privacy permission requests.” A user must handle those steps during native acceptance; this is not a request to stop routine coding or mock tests.

Backend release dependencies remain in [EXAM_SUBMISSION_CONTRACT.md](EXAM_SUBMISSION_CONTRACT.md): authoritative status/receipt, idempotency, save conflict handling and delayed/offline work policy. On the backend attempt route, Reset answer clears a single-choice answer: the empty selection is saved as a revisioned operation, retained offline, merged on recovery and submitted like any other answer (`BackendAttemptRoute.clear.test.tsx`, `attemptAnswers.test.ts`, recorded `clear-*` provider cases). The legacy route still offers no clearing.
