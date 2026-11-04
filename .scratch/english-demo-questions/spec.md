# English demo questions

Status: implemented — reviewed and validated

## Purpose

Replace the desktop exam-day MSW question set with a short English introductory-computing exam so presenters can demonstrate the student flow and accessible question navigation.

## Confirmed decisions

- Change desktop MSW question content only. Real backend questions, Vietnamese translations/support, names, and exam/enrollment titles remain unchanged.
- Supply 10 distinct single-choice questions, with four options each, covering hardware, software, files, internet safety, and simple programming.
- Use concise English stems and options. Omit embedded question-number prefixes because the player provides numbering. Set each question's `stemLang` to `en`.
- Each question has one unambiguous correct choice. Do not introduce scoring, answer reveal, or correct-answer fields in student API responses.
- Give the new question set a fresh mock session identity consistently across all entry paths. Retain old answers, flags, navigation, pending/submitted state, and receipts under their original identities; do not migrate, delete, or replay them into the new demo.
- Keep current durations, deadline calculation, late-entry behavior, check-in, device checks, lecturer-opening simulation, and automatic admission.
- Leave the separate 18-question player showcase at `/thi-thu` and `/desktop-demos/assessment-player` unchanged.

## Exact question content

Order is fixed. Question IDs are `q1` through `q10`. Each question uses option IDs `a` through `d` and displayed letters A through D in the order below. These IDs are safe to reuse only within the new session namespace.

| ID | Stem | A | B | C | D |
| --- | --- | --- | --- | --- | --- |
| q1 | Which device is used to type text into a computer? | Monitor | Keyboard | Speaker | Printer |
| q2 | Which computer component carries out program instructions? | Processor | Monitor | Keyboard | Printer |
| q3 | Which of these is an operating system? | HDMI | USB | Wi-Fi | Windows |
| q4 | What is the main purpose of a folder? | Increase screen brightness | Play audio | Organize files | Charge a computer |
| q5 | Which application is used to visit websites? | Calculator | Web browser | Text editor | File manager |
| q6 | An unexpected email asks for your password. What should you do? | Reply with your password | Forward it to friends | Open every link | Report it without sharing your password |
| q7 | Why should you back up important files? | To keep a copy if the originals are lost | To make the screen brighter | To remove the need for passwords | To increase speaker volume |
| q8 | What is a variable used for in a program? | Displaying every error | Connecting a power cable | Storing a value | Printing a paper document |
| q9 | What is a loop used for in a program? | Naming a file | Repeating instructions | Changing the keyboard layout | Shutting down a monitor |
| q10 | A program starts with a value of 3 and adds 2. What is the new value? | 1 | 2 | 3 | 5 |

Author review key: q1 B, q2 A, q3 D, q4 C, q5 B, q6 D, q7 A, q8 C, q9 B, q10 D. This key is documentation for checking content, not a new runtime field or grading feature.

## Implementation boundaries

- Replace the generated repeated questions in `src/renderer/mocks/handlers.ts` with the exact set above, preferably in a dedicated desktop mock fixture module. Preserve the `{ questions }` response contract.
- Use one shared mock-session identity helper/constant so legacy start, exam-day admission, resumed `inProgress` sessions, and additional enrollments agree. Recommended namespace: `phien-thi-demo-en-v1` for the primary enrollment and `phien-thi-demo-en-v1-${enrollmentId}` for others. Keep identities stable across reloads and distinct between enrollments.
- Existing mock submission receipt/status handling must use the returned new session ID. A saved or submitted old `phien-thi-demo` session must not block or populate the new session.
- The new namespace isolates the old 60-question attempt, including queued q11–q60 rows. Do not add a general persistence migration or reset facility for this change.
- Update affected hardcoded session assertions, including `src/renderer/api/testDay.test.ts`, and the stale fixture comment in `handlers.ts`.
- No edits to canonical shared UI, API contracts, autosave storage schema, production backend, or sibling web source are required.

## Acceptance criteria

1. With MSW enabled, the questions endpoint returns exactly the 10 questions above in fixed order. Each has four nonblank options, valid unique IDs, `stemLang: "en"`, and satisfies the existing question response contract.
2. The response contains no answer key, correctness marker, explanation, score, or grading field.
3. Entering q1 exposes “Question 1 of 10” and the exact stem; q10 exposes “Question 10 of 10”. Contents, unanswered counts, answer selection, review, and submission use the actual 10-question set.
4. No question stem includes a redundant question-number prefix. English question content retains English language metadata through the adapter; existing concise announcement behavior is preserved.
5. Legacy start, normal admission, and `inProgress` all return the new primary session identity. Additional enrollments use distinct new identities consistently across admission and recovery.
6. Seeded old answers, unsynced rows, navigation/flags, pending/submitted attempts, and submission receipts remain intact under old IDs. Entering the new demo does not inherit those states or send their rows as answers for the new session. Existing in-progress scenario semantics remain supported under its new identity.
7. Answering, saving, reloading, and recovering the new demo uses the same new identity and restores its own work normally.
8. Current durations and late-entry deadlines remain unchanged. Lecturer opening still automatically admits the student after device checks.
9. The separate 18-question showcase and real-backend content path remain unchanged.

## Verification and documentation

- Add focused behavioral coverage for the actual MSW questions response and contract, session IDs across entry paths, isolation from seeded old state, and new-session save/recovery. Reuse existing persistence tests where possible; do not duplicate player tests just to restate fixture content.
- Run relevant mock/API/flow tests, typecheck, and required repository checks for the changed paths.
- Update `docs/SPOKEN_CONTENT_ACCEPTANCE.md`: use the new exact English question and total 10 in the default demo listening procedure. Its genuine-Vietnamese-content check must use a separate controlled test fixture or backend exam; do not claim the English demo exercises Vietnamese question speech. Retain Vietnamese support checks and historical validation evidence.
- Preserve the historical native verification recorded in `plans/003-auto-enter-exam-after-lecturer-open.md`; do not rewrite the old session ID as though the historical run used the new fixture.
- No new glossary entry is needed: existing Exam session, Question, Question stem, Option, and Attempt terms describe this change. No ADR is needed for this reversible mock-content change.

## Confirmation

Scope, content category, question count, format, persistence isolation, and unchanged timing were confirmed on 2026-11-03. The student-flow owner approved the exact wording and complete spec on 2026-11-03. Shared understanding is confirmed; implementation remains a separate step and has not been requested by this approval.

- 2026-11-04: Owner invoked implement to proceed. Confirmed test seams: actual MSW HTTP responses/admission paths and public autosave/attempt-recovery interfaces. Confirmed review baseline `42132ff190c718e5d3cee499d0897f5120094d73`.
- 2026-11-04: Implemented the ten questions and shared versioned mock-session identity. Focused tests cover response contract, all admission identities, old answer/receipt isolation, new answer recovery, and pending/submitted attempt isolation. Full suite: 55 files / 396 tests passed outside the sandbox; the sandbox run hit three known secure-storage temporary-file failures. Typecheck, boundaries, and shared UI sync integrity passed. Final two-axis review pending. Manual NVDA listening remains unverified.
- 2026-11-04: Production build and whitespace checks passed. Independent Standards and Spec reviews found zero actionable findings in `42132ff1...9507aa8`. See [validation and review](validation.md). Implementation is complete; manual NVDA listening remains unverified.
