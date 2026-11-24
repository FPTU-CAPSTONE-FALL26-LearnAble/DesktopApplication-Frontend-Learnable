# Ticket 03 verification

Confirmation now reads the selected schedule's authoritative entry status before committing the selection. Pending checks stay on confirmation with visible and announced loading feedback; UI controls and controller guards prevent duplicate confirmation. Closed choices are removed; failed checks remove their assurance and retain independently verified alternatives with Retry. Refresh, sign-out, disposal and later selections invalidate old responses. Confirmation pauses availability polling and resumes it after an unsuccessful check. The existing downstream entry read, local device prerequisites and protected admission remain authoritative.

Validation on 2026-11-08, implementation commit `949ac87`, baseline `82a20409dff9e7abfff66c163fccbff23e3fa759`:

- First keyboard/pending regression failed against the prior implementation because the selected enrollment was committed before the fresh read completed; passed after the fix.
- Schedule UI/controller integration: 58 passed, including closure, failure and recovery, alternatives, keyboard duplicates, pending polling, waiting/start/resume, downstream rejection and superseded responses.
- Mock HTTP: 14 passed, including cutoff/failure between reads without changing retained mock state.
- Provider-backed entry and attempt controller regressions: 20 passed. Existing attempt coverage verifies preserved resumed snapshot/deadline and required protected admission.
- Full regression: 81 files / 758 tests passed.
- Typecheck passed.
- Package boundaries: 304 source files passed; boundary fixtures: 9 passed.
- UI synchronization and git diff whitespace checks passed.
- Production build passed (2494 renderer modules).
- Backend contract gate passed outside sandbox (provider Windows event-log access): 4 provider tests; 28 consumer files / 356 tests; incompatible response and route drift probes passed.
- Standards review: no findings. Spec review: no findings.

Existing jsdom canvas/axe warnings remain non-failing. A trial controller/MSW test exposed the test environment's incompatible AbortSignal implementations; mock HTTP assertions use the existing API seam, while controlled fetch integration covers controller cancellation.

No backend production code, signed authority, synchronized primitives, attempt creation rules, deadlines, retained answers or restriction release changed. Unrelated pre-existing workspace changes excluded from commit. Final test, build and contract output is recorded in the adjacent verification-03 logs.
