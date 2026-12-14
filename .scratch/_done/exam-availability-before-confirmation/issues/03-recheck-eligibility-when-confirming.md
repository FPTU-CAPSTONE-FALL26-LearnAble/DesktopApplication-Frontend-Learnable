# 03: Recheck eligibility when confirming

**What to build:** Confirming an exam performs a fresh eligibility check before advancing. If the exam has closed or cannot be checked, the student stays in an accurate, recoverable availability flow instead of proceeding into a known unavailable exam.

**Blocked by:** 01: Verify availability before showing confirmation.

**Status:** ready-for-agent

## Acceptance criteria

- [ ] Read the selected schedule's authoritative entry status immediately before advancing from confirmation; an earlier discovery or refresh result alone does not authorize advancement.
- [ ] Make the pending check visible and prevent repeated clicks or keyboard activation from launching duplicate confirmation/admission work.
- [ ] Advance eligible check-in waiting, opening waiting, start, and resume cases through the existing flow, preserving local device prerequisites and signed protected admission.
- [ ] If the selected exam becomes unavailable, remove it and return to the updated eligible choice list. When all required outcomes are successfully known and no choice remains, show **No exam available right now**, rather than advancing to a known closed entry screen.
- [ ] If the selected exam cannot be checked, do not advance or claim no exam exists. Provide an accessible retryable uncertainty message and retain other independently verified eligible choices.
- [ ] Retry performs a new eligibility check without creating an attempt or treating the failed read as evidence of permission. Authentication failures continue through existing authentication handling without losing pending work.
- [ ] Coordinate pending confirmation with manual refresh and, when Ticket 02 is present, automatic polling. Ignore superseded responses after a new selection/refresh, sign-out, or disposal; an old response cannot admit another schedule or resurrect a removed choice.
- [ ] Keep downstream entry/admission validation authoritative because eligibility can change after any read. Do not add locks, guarantees of admission, or a bypass for existing protected-admission dependencies.
- [ ] Preserve permitted resumption after the new-entry cutoff, distinct identities, the existing attempt, original deadline, and retained selections. No confirmation eligibility read creates a replacement attempt or releases restrictions.
- [ ] Add UI/controller integration tests with controlled HTTP delays for eligibility changing between discovery and confirmation, duplicate activation, failed checks and recovery, remaining alternatives, no remaining exam, waiting/start/resume success, stale responses, and downstream rejection after a successful recheck. Cover keyboard activation and live feedback.
- [ ] Align existing mock HTTP scenarios to demonstrate closure and failure between display and confirmation without changing backend production behavior or manufacturing signed authority.
- [ ] Run relevant regression tests and type checking plus package-boundary and UI sync checks. Record actual results; include this slice in the full regression/build/contract verification before feature acceptance.

## Scope and testing

Use the feature's source spec in the parent effort directory. Reuse Ticket 01's eligibility classification and partial-result semantics. The user approved existing UI/controller integration with mocked HTTP responses as the main seam; verify outcomes and requests rather than private helper ordering.

This ticket can proceed independently of Ticket 02 after Ticket 01 is complete. Its final composition must remain compatible with confirmation polling. Preserve established renderer/controller/reducer ownership, Unknown metadata, signed-authority decisions, and synchronized UI boundaries. No backend production changes, new API contracts, deadline resets, storage deletion, or unrelated player redesign.

## Comments

- 2026-11-08: Published using the to-tickets skill after the user approved the three-ticket breakdown and blocking edges. Publication does not indicate implementation or verification has completed.
