# Student spoken content

Status: done
Note: real screen-reader listening is unverified; see docs/manual-acceptance.md.

## Confirmed decisions

- Cover the entire student flow: sign-in, device check, waiting, admission, questions, review, and submission.
- Use concise announcements. Announce screen/question context once, rely on focused controls for their labels and state, and reserve automatic interruptions for urgent errors and time warnings.
- Make English the only selectable interface/read-aloud language for now. Keep Vietnamese choices visibly disabled and retain Vietnamese support and translations.
- Preserve the language and wording of actual exam questions and student names; disabling an interface language does not translate exam content.
- Default to external screen-reader speech, switching application Read aloud off even for previously saved On settings. Keep Read aloud as an explicit opt-in alternative for students without a screen reader; do not rely on automatic screen-reader detection.
- On question entry, present “Question N of total” and the stem once. Read options as the student navigates to them. Preserve standard control labels and selection state, while removing redundant region names and repeated content.
- Keep successful autosaves and ordinary timer ticks silent. Announce connectivity/save problems when their state changes and each time warning once. Keep save status and remaining time available to read on demand.

## Reported example

On a question, the student hears “question 5 of 60 region mark”, followed by the question in an English voice and then a Vietnamese voice. Radio choices similarly report their state and repeat option wording in both voices.

## Findings to verify during implementation

- The desktop document declares Vietnamese despite English interface copy.
- Navigation and submission can both announce content and focus a heading containing the same content.
- Radio selection adds a live announcement containing option text alongside native control feedback.
- Optional Read aloud observes live regions and can add synthesized speech when an external screen reader is also running. The reported two-voice behavior is consistent with overlapping speech paths, but has not yet been reproduced with the student's screen reader.
- Multiple device-check announcements can target the same live region in one frame.
- Desktop live settings currently omit a language selector; Vietnamese-specific voice controls exist in the sibling web accessibility feature. Implementation scope for those controls needs to remain explicit.

## Implementation and acceptance

- Correct the English interface document language and conflicting focus/live announcements across the student flow.
- Treat keyboard/radio feedback and gesture feedback separately: retain explicit feedback when a gesture has no focused native control to speak its result.
- Retain Vietnamese support while disabling selectable Vietnamese interface/voice options wherever relevant to the student flow; do not add unrelated language controls.
- Preserve canonical shared UI ownership and the richer desktop player while updating shared components.
- Verify focus order, accessible names, announcement calls, saved Read aloud settings, English language policy, and existing exam behavior with focused automated checks.
- A real screen-reader listening check is required to establish that the reported English/Vietnamese repetition is resolved; automated checks alone cannot certify the spoken output.
- No architectural decision record is needed for these reversible behavior and copy changes. The existing glossary already distinguishes application Read aloud from an external screen reader.

## Comments

- 2026-11-03: Student confirmed the scope, temporary English-only selection, and concise announcement policy above. Implementation awaits completion and confirmation of the design interview requested through grill-with-docs.
- 2026-11-03: Student confirmed screen-reader defaults, resetting saved Read aloud On settings, question-entry/option reading order, and quiet background updates. No product decisions remain open; final shared-understanding confirmation is pending.
- 2026-11-03: Student explicitly invoked implement-spec to implement this recorded spec. Confirmed testing rendered screens/actions, saved settings/browser speech, and language controls; confirmed review against 15ca833bb8faa3a73935f5a0652d1db9ac1c0d4b.
- 2026-11-03: Implementation tickets 01/02/04 and integrated acceptance 03 completed. Desktop full suite passed 52 files / 388 tests, typecheck/build/boundaries/sync passed; canonical web checks and known baseline failures are documented in [acceptance evidence](../../docs/SPOKEN_CONTENT_ACCEPTANCE.md). Real NVDA listening remains pending external acceptance; no audible-output certification is claimed.
- 2026-11-03: Ticket 05 resolved both spec-review findings and the nonblocking standards duplication. Final integrated checks passed 52 files / 391 tests, typecheck, build, boundaries and all nine fixtures, sync integrity, and whitespace checks. Implementation branches are retained; temporary worktrees are removed. Real NVDA listening remains unverified.
