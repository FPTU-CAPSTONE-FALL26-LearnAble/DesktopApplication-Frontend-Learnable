# English demo validation

Implementation commit: `9507aa8`. Review baseline: `42132ff190c718e5d3cee499d0897f5120094d73`. Validated on 2026-11-04.

- Full Vitest suite: 55 files, 396 tests passed. The initial sandbox run failed three preexisting secure-storage temporary-file tests; rerunning outside the sandbox passed all tests.
- Typecheck, production Electron/renderer build, package boundaries (244 source files), shared UI sync integrity, and whitespace checks passed.
- Focused tests exercise the actual MSW question response and all session entry identities, old answer/receipt retention, new-session answer save/recovery, and isolation of pending/submitted attempt state.
- Tests first demonstrated the old 60-question response and old session identity failing the new requirements, then passed after implementation.
- Existing jsdom/axe canvas warnings remain; automated tests do not certify audible speech. Manual NVDA listening remains pending under the updated acceptance procedure.

## Standards

No documented breaches found. Changes respect README ownership boundaries, leave synchronized UI untouched, keep HTTP work in the established mocks, and use the documented `.scratch/<feature>/spec.md` location. Names and tests follow the glossary's distinction between sessions, attempts, answers, and receipts.

No actionable judgment-based smells found. Repeated question object shapes are explicit fixture data. `demoSessionId()` consolidates session identity across entry paths. Literal expected IDs provide independent assertions.

## Spec

No missing or partial requirements, scope creep, or incorrect implementation found. All ten questions, options, IDs, and English metadata match the approved spec. Responses contain no grading fields. The shared helper covers legacy start, admission, and recovery; persistence and receipts remain separated by session ID. Timing, array-derived totals, language adaptation, the separate showcase, production paths, and historical verification remain correct.

Review totals: Standards 0 findings; Spec 0 findings. No worst issue on either axis.
