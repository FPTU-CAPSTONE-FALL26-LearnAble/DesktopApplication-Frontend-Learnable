# 13: Answer multiple-response questions

**What to build:** A student can sit a paper that contains multiple-response questions. They select and deselect options, hear what the question allows and how many they have chosen, and their answers are saved, recovered and submitted with the same safety as single-choice answers.

**Blocked by:** [12](12-clear-a-single-choice-answer.md)

**Status:** ready-for-agent

**Source:** [Answers](../spec.md#answers)

- [ ] The save and submission request contracts accept a multiple-response answer: any distinct subset of the question's options, including none.
- [ ] The existing multiple-response question component from the synced pattern library is wired to the attempt adapter; no local fork of the pattern is created.
- [ ] Each option can be selected and deselected by keyboard. A screen-reader user hears that several selections are allowed and how many are currently chosen.
- [ ] A multiple-response question counts as answered when at least one option is selected; contents and review reflect that.
- [ ] Each change is a durable operation with a revision. Journal retention, uncertain-save recovery, revision conflicts, recovery merging and final-answer outcomes at submission all work for multiple-response answers.
- [ ] The whole-paper check blocks only papers that contain an essay question; such a paper keeps today's blocked explanation and nothing in it is editable.
- [ ] A paper mixing single-choice and multiple-response questions is fully answerable.
- [ ] The backend attempt provider test exports a recorded multiple-response save, a conflict, and a submission with final answers; the simulator supports the type.
- [ ] Route-level tests cover selection, announcement, recovery after reload and submission.
- [ ] `npm run check` and `npm run test:contract` pass.

## Comments

- 2026-11-13. Published after the user approved the breakdown. Today a single non-single-choice question blocks the whole paper. Essay questions are out of scope for this spec.
