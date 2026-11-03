# Resolve spoken-content review findings

Status: ready-for-agent
Lifecycle: open
Blocked by: 01, 02, 03, 04
Spec: ../spec.md

Fix all material review findings and the small heading-description duplication in one implementation branch. Read aloud currently resolves associated labels only for HTMLInputElement, but rendered Radix radios are labelable buttons with an empty textContent; opt-in speech must include their actual option labels. Verify selection changes on the focused control also speak the correct state without duplicate option announcements. Exercise rendered exam controls through the already-approved screen/action and browser-speech seams, using TDD vertical slices.

Consolidate the repeated hidden heading-description/focus lifecycle in useDeviceCheck and useTestDayScreen into a small renderer accessibility helper. Preserve existing description references, remove only the helper's own reference during cleanup, and keep focus/context behavior unchanged. Avoid broad unrelated refactoring. Resolve any additional verified spec-review findings before reporting.

Update acceptance evidence and review record after validation. Do not edit synchronized shared files, the unrelated .env.example, or user-owned untracked docs. Merge the integration tip before reporting; commit source/tests/ticket and mark Lifecycle resolved with red/green evidence.

## Comments

- Standards review: zero hard violations; one possible Duplicated Code smell in hidden heading-description handling.
- Spec review: verified missing opt-in labels on rendered Radix radios; final review was interrupted by usage limit and is being completed after the student's continue instruction.
