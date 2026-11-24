# Ticket 01 verification

Implemented on 2026-11-08 on `feat/windows-restricted-exam-client`.
Baseline: `aac5f9f722eafb11920af9e304c99d9c65b49823`.

Discovery now checks each schedule's authoritative entry status before publishing confirmation choices. Terminal or disallowed states are hidden. Check-in/opening waits and permitted start/resume choices remain visible. Complete empty results, discovery/check failures, and partial failures have distinct accessible screens and Retry. Refresh/retry generations and aborts reject stale results. Reads do not start attempts or modify stored work. Mock none and expired check-in cases now report authoritative unavailability.

Automatic confirmation polling and the final confirmation recheck remain scoped to tickets 02 and 03.

## Validation

- Red: the new closed-schedule UI/controller test failed against the original behavior.
- `npm run typecheck`: passed repeatedly after implementation and accessibility changes.
- Targeted exam-day regression: 172 tests passed before the final coverage additions; final schedule UI/controller file: 27 tests passed. Full regression below includes the final additions and mock scenarios.
- `npm test -- --reporter=dot`: 81 files, 724 tests passed.
- `npm run check:boundaries`: passed, 304 source files. Initial test-only cross-feature/Node imports were removed rather than changing package rules.
- `node --test scripts/check-boundaries.test.mjs`: 9 tests passed.
- `npm run sync:check`: passed; synchronized UI remains intact.
- `npm run build`: passed; final build repeated after accessibility review.
- `npm run test:contract`: sandboxed provider tests failed because Windows denied access to the .NET Runtime event log. After an approved run outside the sandbox, the gate passed with fresh provider exports, 28 consumer test files / 322 tests, and both incompatible-response/route drift probes.
- `git diff --check`: passed.

The test suites emit existing jsdom canvas/axe diagnostics while passing. No backend production changes were made.

## Standards

Independent review found no actionable documented-standard or baseline-smell findings. Boundary tooling issues identified during validation were corrected.

## Spec

Independent review found one accessibility issue: partial-check failures were visible but absent from announcements. Fixed by including the warning in status announcements, heading descriptions, and repeat speech; integration assertions verify it. Radio descriptions now include availability labels. Existing provider-backed resumption tests verify original attempt identity and deadline. Re-review found no remaining actionable ticket-01 findings.

Final review: Standards 0 findings; Spec 0 remaining findings.

## Workspace

Pre-existing changes to `.env.example`, `.gitignore`, `.vscode/settings.json`, root compatibility/contract documents, and untracked `GLOSSARY.md` were left untouched and excluded from the implementation commit. This report remains local under the repository's ignored `.scratch` directory.
