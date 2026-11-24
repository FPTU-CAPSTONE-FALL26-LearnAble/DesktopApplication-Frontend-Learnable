# 12: Clear a single-choice answer

**What to build:** A student who has chosen an option for a single-choice question can change their mind and leave the question unanswered. The cleared answer is saved, kept across interruption and submitted like any other.

**Blocked by:** None (can start immediately)

**Status:** resolved

**Source:** [Answers](../spec.md#answers)

- [x] The save and submission request contracts accept a single-choice answer with zero or one selected option.
- [x] The player offers a keyboard-operable way to clear the current selection, with an accessible name, and announces that the answer was cleared.
- [x] A question with an empty selection counts as unanswered in the contents and review views.
- [x] The empty selection is a durable operation: it has a revision, is acknowledged by the exam service, is retained in the journal when offline, is merged correctly on attempt recovery, and is included in the final answers at submission.
- [x] Clearing an answer that was never saved issues no request.
- [x] The backend attempt provider test exports a recorded case of clearing a saved single-choice answer; tests replay it.
- [x] `npm run check` and `npm run test:contract` pass.

## Comments

- 2026-11-13. Published after the user approved the breakdown. On `origin/main` the exam service accepts a single-choice answer with at most one selected option; the desktop contract currently demands exactly one.
- 2026-11-14. Implemented on `feat/windows-restricted-exam-client`. `npm run check` and `npm run test:contract` pass. The synced player's Reset answer button (announces "Selection cleared") is now enabled on the backend attempt route only; the legacy route still offers no clearing. A clear is a no-op when the question is already empty or about to be, and a selection the exam service never received is dropped with no request. A selection that is pending (possibly received) is still sent before the clear: whether it landed is unknown, so the clear follows it as a successor. The backend export gains `clear-created`, `clear-save`, `clear-save-empty`, `clear-operation-accepted`, `clear-snapshot` and `clear-submission` (`DesktopAttemptContractTests.cs`, uncommitted in Backend-LearnAble). The player acceptance and submission-contract docs were updated outside the commit (`docs/` is git-ignored).
