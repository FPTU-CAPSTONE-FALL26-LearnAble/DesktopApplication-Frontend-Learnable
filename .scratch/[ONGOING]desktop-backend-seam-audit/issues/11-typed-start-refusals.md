# 11: Typed start refusals

**What to build:** When the exam service will not start an attempt, the student is told which of three things to do: wait, see the invigilator, or report that the exam itself has a problem. A refusal is no longer indistinguishable from an outage.

**Blocked by:** None (can start immediately)

**Status:** resolved

**Source:** [Start refusals](../spec.md#start-refusals)

- [x] Main's backend client reads the first error entry from a refusal body, bounded in size and accepted only when it matches the stable-code pattern. Nothing else from the body is carried.
- [x] A conflict response carrying a known start-refusal code is a typed refusal. A conflict with no recognised code is treated as a possible creation race and answered with a read-only lookup. Creation is still attempted at most once per admission.
- [x] The refusal reasons shared between main and the exam window distinguish three outcomes:
  - **Wait**: the exam is not open. The student returns to the polling waiting screen.
  - **See the invigilator**: check-in required, camera seat required, entry window closed, exam unavailable for this enrollment. Each has its own spoken message.
  - **Exam problem**: paper unavailable, timing configuration conflict. The student is told the exam itself is misconfigured.
- [x] Each refusal is announced once in plain language. Restrictions are released exactly as for today's failed admission.
- [x] A network failure, timeout or server fault is still reported as the service being unreachable, with different wording from any refusal.
- [x] The exam window's HTTP error model gains a conflict kind; conflicts no longer share a kind with server faults. Existing recovery that keys on server faults behaves as before.
- [x] ADR 0006 is amended: the stable refusal code may be read from a response body; nothing else may.
- [x] The backend attempt provider test exports one recorded refusal per code; tests replay each through main's fetch port and assert the outcome and announcement.
- [x] `npm run check` and `npm run test:contract` pass.

## Comments

- 2026-11-13. Published after the user approved the breakdown. On `origin/main` every start refusal is a 409 with the stable code first in the error list: `EXAM_NOT_OPEN`, `CHECK_IN_REQUIRED`, `CAMERA_REQUIRED_UNAVAILABLE`, `ENTRY_WINDOW_CLOSED`, `EXAM_UNAVAILABLE`, `PAPER_UNAVAILABLE`, `TIMING_CONFIGURATION_CONFLICT`. Main currently treats every 409 as a creation race, so all of them collapse into "unavailable".
- 2026-11-14. Implemented in d0f818f on `feat/windows-restricted-exam-client`. `npm run check` and `npm run test:contract` pass. A wait refusal keeps the student on the waiting screen until the entry status carries an opening time, so it is announced once rather than re-admitted every poll. A closed entry window and exam-problem refusals offer no retry. The ADR 0006 amendment and the backend export (`DesktopAttemptContractTests.cs`, uncommitted in Backend-LearnAble) live outside this commit: `docs/` is git-ignored.
