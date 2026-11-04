# Student spoken-content acceptance

Implemented and reviewed on desktop integration `29a36a2`, 2026-11-03. Automated acceptance passed; real NVDA listening remains unverified. No NVDA/Narrator process or installed NVDA was found in this environment. This report does not certify audible output or resolve the student's original two-voice report by listening.

## Verified evidence

Final validation ran against the merged application source, including review corrections, in the main desktop worktree. Temporary implementation worktrees have been removed; their committed branches remain available.

| Check | Result |
| --- | --- |
| Full desktop Vitest, with filesystem permissions for the secure token vault | 52 files, 391 tests passed; zero failures/skips. JSON: `D:/Study/2026_Fall/SEP490/artifacts/spoken-final-tests.json`. |
| `npm run typecheck` | Passed. |
| `npm run build` | Passed; Electron main/preload and renderer production bundles built. |
| `npm run check:boundaries` | Passed, 239 source files. |
| `node --test scripts/check-boundaries.test.mjs` | 9 fixtures passed. |
| `npm run sync:check` | Passed. Manifest source `a35bc31920cc67bcd862ad23eed702c8d52b767a`, tree hash `3070d00321657d5a000274c68e907a82d7450f3cc8be6ccf227cedf4382335e9`. |
| `git diff --check` | Passed. |
| Canonical web companion `fix/student-spoken-content` at `a35bc31` | Ticket 01 records 38 files / 180 tests and production build passed. |

Canonical web full lint still has 672 errors and one warning; touched existing files have the same diagnostics as their reconciled baseline. Existing web literal-color/style checks also fail on the baseline. These are recorded in ticket 01; repository-wide web checks are not all green. Automated DOM/speech-API checks cannot establish visual contrast or external screen-reader speech.

Approved rendered-screen/action and persisted-settings/browser-speech tests cover question focus and radio selection, keyboard versus gesture feedback, sign-in failures, combined device notices, admission context/errors, review/submission focus, offline/save transitions, quiet timer ticks and one-time warnings, legacy speech consent and later opt-in, mutation deduplication/cancellation, and English-only voice choices. Existing integration tests include the real answer queue and submission/recovery flow with mocked HTTP. Review added rendered-control regressions for opt-in radio labels and focused selection feedback; these verify application behavior without claiming audible-output certification.

## Review fixes verified on 2026-11-03

The post-implementation spec review found two application Read aloud gaps: actual Radix radio buttons were spoken without their sibling label, and selecting an already focused unchecked option left its last spoken state unchanged. Both were reproduced through the rendered `ExamAssessmentPlayer` and its real shared `MultipleChoiceQuestion` controls, with the browser speech API as the observable boundary. The label regression first failed with “Not selected” instead of “Same label. Not selected”, then passed. The next vertical slice first failed with zero selected-state utterances for both Space and click, then passed; ArrowDown also produces exactly one utterance for the newly focused selected option, without the old option's deselection. Read aloud Off still produces no application speech. Labels resolve through their associated HTML control, including wrapping labels. State observation coalesces with roving focus; pending work is cleared when Read aloud is disabled or stopped.

The extracted renderer `useHeadingContext` keeps existing description IDs, adds its own context, and removes only its own reference during cleanup. Device-check and test-day route tests retain their existing focus/context expectations; synchronized shared sources were unchanged.

Review-fix validation in `fix/spoken-review-fixes`: the four focused test files passed **48 tests** (Read aloud settings/browser speech, rendered desktop exam player, device-check routes, and test-day routes). The final merged full suite passed **391 tests**, with typecheck, build, all boundary checks, sync integrity, and whitespace checks passing. Existing jsdom canvas diagnostics from axe were emitted; these automated checks do not verify visual contrast. Real NVDA listening remains pending, and neither review fixes nor DOM/speech-API tests establish that the original audible repetition is resolved.

## Standards

No hard documented-standard violations were found. One nonblocking possible Duplicated Code smell identified repeated hidden heading-description handling in device-check and exam-day hooks. It was resolved with the small renderer `useHeadingContext` helper, preserving existing descriptions and cleanup behavior. Shared ownership and canonical synchronization remain intact.

## Spec

Two findings were resolved: P1, opt-in Read aloud omitted labels on actual Radix radio buttons; P2, selecting an already-focused option left its spoken state unchanged. Rendered-player red/green regressions now verify labels, Space/click confirmation, and single feedback during arrow navigation. No additional material scope creep was identified in the English-only voice controls.

Review totals: Standards zero hard violations and one resolved nonblocking duplication; Spec two resolved findings, with missing radio labels the highest-priority issue. No review findings remain open; actual NVDA listening is still pending.

## Manual NVDA listening procedure — pending

Use a disposable test candidate/attempt and development mocks or an equivalent backend fixture. Do not reset a real candidate's work. The MSW fixture served by `src/renderer/mocks/handlers.ts` has 10 English introductory-computing questions. The primary mock session is `phien-thi-demo-en-v1`; old demo work remains stored under its original session IDs. Enter through the exam-day flow to use the new set. Question 1 is the English example below. For browser-only development the documented `VITE_BROWSER_DEMO=true` flag is required; native acceptance should also be repeated in Electron. Record app commit, Windows/NVDA versions, speech synthesizer/voice, automatic language-switching setting, test environment, observed utterances and pass/fail for each step. NVDA Speech Viewer can help capture its output; listening is still required to detect a simultaneous application voice.

1. Start NVDA, use English interface speech, and open Accessibility. Confirm **Read aloud** is off. Sign in by keyboard, including one invalid-password attempt: hear the focused error summary once. Continue with the test candidate's exam confirmation and device check. Screen entry context should occur once; camera success plus unavailable gesture input should be one coherent notice. Handle device permissions yourself.
2. In the waiting flow, simulate lecturer opening using the development control or have the test lecturer open the exam. Initial Contents focus should convey the exam and duration once. Navigate to question 1 with the keyboard. Its exact expected content is **“Question 1 of 10. Which device is used to type text into a computer?”** once. NVDA may add “heading level 2”; it should not prepend a redundant named question region, repeat the stem through a live message, or repeat the English content in a second voice. Options should wait for navigation to them.
3. Tab to the first radio. Its content name is exactly **“Monitor”**. Expect native feedback such as **“Monitor, radio button, not checked, 1 of 4”**. Press Down/Right to select the next radio: its name is exactly **“Keyboard”**, with feedback such as **“Keyboard, radio button, checked, 2 of 4”**. NVDA's role/state wording and ordering depend on verbosity settings; each focused option name/state must occur once per action without a second application reading or repeated question stem. Verify the checked state and visible answer agree. Native group/legend context is permitted.
4. Move between questions, Contents and Review; cancel a submission dialog and close Accessibility. Check meaningful focus and that context is not also spoken by a competing live announcement. Submit the disposable attempt: hear the focused receipt once. With gesture hardware available, repeat one answer via gesture: explicit gesture confirmation should remain because no focused native radio owns that action.
5. During an attempt, wait through ordinary countdown ticks and a successful autosave: both remain quiet, while time/save status remain readable on demand. Simulate loss of connectivity and repeated edits/retries: hear the changed problem once, without repeated identical messages. Restore connectivity: hear one restoration message. Exercise each time-warning threshold in a controlled test session; each warning should occur once. Check an urgent admission/save failure and its readable recovery message.
6. Use a separate controlled test fixture or backend exam containing a genuine Vietnamese question. The default 10-question English demo cannot validate this step. Preserve the Vietnamese question's exact wording and student name. An NVDA voice/language change for genuine Vietnamese content is expected when configured; replaying the same content in English and Vietnamese is a failure. English-only interface selection does not translate exam content.

## Legacy Read aloud migration and explicit alternative

On a disposable development profile, seed the old local-storage setting before app startup/rehydration:

```js
localStorage.setItem("learnable.a11y", JSON.stringify({
  state: { textScale: 150, dark: true, readAloud: true }, version: 0
}));
```

Restart the app. Expect Read aloud off, text size 150%, and dark theme retained. Version 1 migration resets legacy consent once. With NVDA running, keep Read aloud off and confirm there is only the NVDA speech path.

Then stop NVDA for the separate application-speech test, explicitly turn Read aloud on, navigate between a question and its controls, and trigger a live error. Expect focused context/changed feedback once through the computer voice, with stale queued context cancelled. Reload: the later explicit opt-in must persist. Turn it off: queued application speech should stop. There is no automatic screen-reader detection; deliberately enabling both speech paths can still cause overlapping voices.

## English interface and retained Vietnamese choices

Desktop declares the document language as English and provides no language or voice selector. Its Accessibility dialog contains text size, Read aloud and dark theme; no unrelated selector was added.

The canonical web companion branch at `a35bc31` owns student accessibility voice selection. Open its Accessibility settings and Voice list. English voices must be selectable; installed Vietnamese voices must remain visible but disabled with a temporarily-unavailable explanation. If no Vietnamese voice is installed, the disabled Vietnamese placeholder remains. A saved Vietnamese URI should normalize to an available English voice; Preview voice uses English and Save persists the selected English URI. With no English voice available, Preview/Save are disabled and the unavailable message is shown. Vietnamese voice enumeration, translations and genuine exam-content language metadata remain in source.

## Listening record

Status: **pending external acceptance**. Tester, device, NVDA version/voice, actual utterances and outcome have not been supplied. Complete the procedure above and attach observations before declaring the reported spoken repetition resolved by real listening.
