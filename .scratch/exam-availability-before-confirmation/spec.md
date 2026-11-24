# Verify exam availability before confirmation

Status: ready-for-agent
Published: 2026-11-08
Project: LearnAble Desktop
Test seams: confirmed by the user on 2026-11-08

## Problem Statement

A student sees an exam on the confirmation screen, confirms it, and is then told that its entry window is closed. The confirmation screen offers an action that cannot succeed and makes the student believe an exam is available now.

Discovery currently lists authorized schedules overlapping today, but does not establish current entry eligibility. Schedule choices bypass the legacy availability filters, and authoritative entry status is fetched only after confirmation. Persisted mock schedules can reproduce the mismatch after their entry cutoff has passed.

The displayed shift range is not the entry window. In the reported mock example, the shift is 15:55–17:25, but new entry closes at 16:05. The real backend uses its configured entry cutoff. Existing attempts may remain resumable after new entry closes.

## Solution

Check authoritative entry eligibility before offering an exam for confirmation. Show exams the server allows the student to wait for check-in, wait for opening, start, or resume. Hide exams unavailable for these actions.

Show **No exam available right now** only when successful availability checks establish that none qualify. When availability cannot be checked, explain the uncertainty and offer Retry. Keep independently verified eligible exams visible if another schedule cannot be checked.

Refresh eligibility while confirmation is open and recheck the selected exam before continuing. If it closes, remove it; keep other eligible choices, or show the verified empty state. Preserve the same attempt and deadline for permitted resumption.

## User Stories

1. As a student, I want only currently eligible exams offered for confirmation, so that the next action is meaningful.
2. As a student, I want an unavailable exam hidden, so that I am not invited into a closed entry flow.
3. As a student, I want a clear empty state when no exam is available, so that I know there is nothing to enter now.
4. As a student, I want to see an exam awaiting invigilator check-in, so that I know which exam I am waiting for.
5. As a student, I want waiting-for-check-in exams labelled clearly, so that visibility is not mistaken for permission to start.
6. As a student, I want lecturer opening to remain authoritative, so that a scheduled time alone does not start my exam.
7. As a student, I want to resume an eligible existing attempt after the new-entry cutoff, so that a restart does not exclude me.
8. As a student, I want my attempt identity and deadline preserved, so that availability refresh does not replace my attempt or extend its time.
9. As a student, I want closed, cancelled, checked-out, and submitted exams excluded from entry choices, so that completed or unavailable work is not offered again.
10. As a student, I want eligibility to refresh while I view confirmation, so that closed exams disappear without a reload.
11. As a student, I want a final eligibility check when I confirm, so that stale screen data does not advance me into a known unavailable exam.
12. As a student, I want another eligible choice retained when my selected exam closes, so that I can continue with an available exam.
13. As a student, I want availability-check failures distinguished from an empty result, so that a connection problem does not falsely mean no exam exists.
14. As a student, I want Retry after an availability-check failure, so that I can recover without signing in again unnecessarily.
15. As a student, I want verified exams to remain usable when another schedule check fails, so that a partial failure does not block all choices.
16. As a student, I want an explanation when some schedules could not be checked, so that I understand the visible list may be incomplete.
17. As a student, I want stale responses ignored after sign-out or a different selection, so that an old request cannot restore the wrong exam.
18. As a keyboard or screen-reader user, I want availability changes and retry controls accessible, so that I can understand and operate the flow independently.
19. As a maintainer, I want simulated schedules to obey the same visibility rules, so that demonstrations do not conceal entry failures.
20. As a maintainer, I want regression tests through existing UI/controller seams, so that behavior stays correct without coupling tests to private helpers.
21. As a maintainer, I want ordinary eligibility kept separate from protected admission, so that showing an exam cannot bypass signed authority or local prerequisites.

## Implementation Decisions

- Keep ordinary schedule discovery and entry-status HTTP calls in renderer adapters. Keep asynchronous coordination in the exam-day controller and state transitions in its reducer. Preserve established process and feature ownership.
- Discover all authorized schedules using existing pagination, then check their authoritative entry status before publishing selectable confirmation choices. A schedule's presence in discovery is not proof of current availability.
- Use the existing schedule entry-status endpoint. Do not add backend routes, fields, configuration, production behavior, dependencies, or database changes for this feature.
- Classify visibility using authoritative entry state and existing permission semantics. NotCheckedIn remains visible and clearly labelled as waiting for check-in. WaitingForOpen remains a waiting opportunity. ReadyToStart and InProgress must satisfy the existing start/resume permission checks. Unavailable, Submitted, and CheckedOut are excluded from confirmation choices. Cancelled or closed schedules must not be offered contrary to authoritative eligibility.
- Do not infer eligibility from shift start/end, a fixed ten-minute rule, local clock calculations, or display metadata. Preserve the backend's existing-attempt exception after new entry closes.
- Retain per-schedule checked, eligible/ineligible, and failed/unknown outcomes as needed to distinguish partial results. Unknown outcomes are never selectable merely because discovery returned them.
- When all checks succeed and no schedule qualifies, show the exact primary empty-state text **No exam available right now**. This describes current availability, not absence of schedules later today.
- If no eligible exam is known and one or more required checks fail, show **Unable to check exam availability** and Retry instead of the verified empty state. A discovery failure follows the same distinction.
- With partial failure, retain verified eligible exams and show an accessible explanation that some availability checks failed, with Retry. Hide unchecked choices until successfully verified. A failed recheck removes that exam's current eligibility assurance without discarding independently verified choices.
- Continue to distinguish transport/authentication failures from definitive business unavailability. Preserve existing authentication handling and pending attempt work.
- Recheck eligibility serially at the existing five-second polling cadence while confirmation is open. Stop or invalidate polling on leaving the screen, sign-out, or disposal; prevent overlapping poll requests from accumulating. Manual refresh and Retry must also refresh eligibility.
- Revalidate the selected exam immediately before advancing from confirmation. Prevent duplicate confirmation while this read is pending. If unavailable, return to the updated choice list or verified empty state rather than advancing to a known closed entry screen. If the check fails, retain a visible retryable uncertainty state.
- Availability may change after any read; subsequent entry and protected-admission checks remain authoritative. Do not promise that a pre-confirmation read locks eligibility.
- Preserve selection across refresh when the selected schedule remains eligible. If it becomes unavailable, remove it and use the existing selection behavior for remaining eligible choices. Do not resurrect it from stale responses.
- Scope asynchronous results to the current authenticated flow and refresh generation. Ignore stale results after refresh, selection changes, sign-out, or disposal.
- Preserve candidate, schedule, enrollment, and attempt identity distinctions. Visibility checks do not start attempts, alter deadlines, discard pending answers, create replacement attempts, or release native restrictions.
- Keep local device readiness and signed protected admission as separate prerequisites. Ordinary entry status does not become signed admission evidence. Respect the existing decisions separating restriction state, attempt outcomes, and signed authority verified in main.
- Align development mocks with these rules. The none scenario must demonstrate no currently eligible exam; it must not accidentally offer a future or persisted closed schedule as eligible. Existing stale persisted mock data must be filtered by authoritative eligibility rather than deleted as a workaround. Retain waiting, several-choice, late-entry, and resumable-attempt scenarios.
- Preserve keyboard navigation, sensible focus after a choice disappears, accessible live status announcements, existing Unknown metadata labels, and upstream synchronized UI ownership. Make feature-local changes without editing synchronized UI primitives.

## Testing Decisions

- The user confirmed the primary seam: exercise existing exam-day UI and controller integration with mocked HTTP schedule and entry-status responses, including polling, partial failures, and stale responses. Add focused reducer tests only where state-transition coverage is useful.
- Test externally visible choices, messages, enabled actions, navigation outcomes, HTTP behavior, and preserved identities. Avoid assertions about private helper call order or tests that simply mirror implementation structure.
- Reuse the established schedule-route integration tests, provider-backed entry-status controller tests, reducer tests, and MSW scenario tests. Prefer these existing seams rather than introducing a new test harness or production testing interface.
- Verify an otherwise discoverable expired-entry schedule never appears as confirmable and a fully checked empty result shows **No exam available right now**.
- Verify check-in waiting, lecturer-opening waiting, valid start, and permitted resume are visible with appropriate labels. Verify submitted, checked-out, cancelled, and unavailable cases are hidden.
- Verify an eligible existing attempt remains resumable after new-entry cutoff with the same attempt ID and deadline. Check that no availability request creates or replaces an attempt.
- Verify initial checking does not expose unchecked choices. Test discovery failure, all eligibility checks failing, eligible-plus-failed results, and ineligible-plus-failed results. Uncertainty must never become the verified empty state.
- Verify Retry repairs partial failure without hiding independently verified eligible choices or replaying admission. Verify successful recovery to both eligible and empty results.
- Advance fake time to exercise periodic refresh. Verify a selected exam closing removes it, other choices remain usable, and an empty list replaces confirmation when appropriate. Verify stable selection across reordering.
- Verify confirmation performs a fresh eligibility check, disables duplicate confirmation, and handles closure or network failure before advancement. Preserve downstream handling when eligibility changes after that check.
- Verify delayed results cannot update a newer refresh generation, a different selected flow, a signed-out account, or a disposed controller. Verify polling remains serial and is cleaned up.
- Verify keyboard selection, accessible retry controls, status announcements, and focus when an exam disappears. Keep missing metadata displayed as Unknown.
- Verify mock none, late, inProgress, and several scenarios through the same flow. Include persisted closed mock schedules so resetting storage is not required for correctness.
- Continue provider-backed contract verification for existing schedule and entry responses; do not fabricate provider success cases or widen backend scope.
- Run desktop type checking, relevant and full regression suites, package-boundary checks and their fixtures, UI sync integrity, build, and the existing backend compatibility gate where its prerequisites are available. Record actual failures and blockers rather than treating old verification logs as new evidence.

## Out of Scope

- Backend production changes, new APIs, database schema changes, migrations, deployment, and institution entry-policy changes.
- Hardcoding the mock's entry cutoff as production policy or treating a shift window as the entry window.
- Production signing, issuer/key distribution, protected-entry bypasses, native control changes, or unsigned unlock authority.
- New attempt creation or cancellation rules, deadline extensions, replacement attempts, and changes to saved-answer/submission recovery protocols.
- Multiple active desktops, handover, concurrent-edit merging, exclusive-device locks, and device leases.
- General player redesign or the separately reviewed player flags, countdown, settings, and focus regressions, except accessibility behavior directly affected by availability changes.
- Deleting retained answers, legacy records, or persisted mock state as an availability fix.
- Publishing a public issue or committing/pushing application changes as part of this spec-writing task.

## Further Notes

This is a follow-up to the existing desktop/backend contract-alignment effort. It corrects when eligibility is established and displayed; it does not replace the backend's authority or the existing protected-admission dependencies.

The reported schedule was generated with development mocking enabled. The persisted timestamps explain how a schedule can remain listed after its mock entry cutoff, but the actual stored state was not inspected. The confirmed code defect is that discovery exposes schedules before entry eligibility is checked.

The user approved the visibility rule, resumable-attempt exception, distinction between empty and failed checks, check-in waiting visibility, automatic refresh plus confirmation recheck, and partial-failure behavior. The user then approved implementation, and invoked to-spec before any application edits. This document captures that agreement; publishing it is not evidence that implementation or tests have completed.

## Comments

- 2026-11-08: Synthesized using the explicitly invoked to-spec skill. The user confirmed existing UI/controller integration and mocked HTTP responses as the primary test seam, with focused reducer tests where needed. Published to the project's local Markdown tracker as ready-for-agent. No application implementation changes were made during synthesis.
