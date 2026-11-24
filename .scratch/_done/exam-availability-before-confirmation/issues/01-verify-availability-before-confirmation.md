# 01: Verify availability before showing confirmation

**What to build:** Students see only exams whose current server eligibility permits waiting for check-in, waiting for opening, starting, or resuming. A closed exam is never offered merely because discovery lists its schedule. Empty results and failed availability checks have distinct, recoverable screens.

**Blocked by:** None (can start immediately).

**Status:** ready-for-agent

## Acceptance criteria

- [ ] Discover all authorized schedules using existing pagination and check their entry status before exposing selectable confirmation choices. Do not briefly offer unchecked schedules during loading.
- [ ] Keep NotCheckedIn visible with a waiting-for-check-in label, and retain eligible WaitingForOpen choices. ReadyToStart and InProgress follow existing start/resume permission semantics. Hide Unavailable, Submitted, CheckedOut, and schedules whose authoritative status disallows entry or resume.
- [ ] Use server eligibility rather than shift times, local clock calculations, or a hardcoded mock cutoff. An eligible existing attempt remains resumable after new entry closes, with its original identity and deadline.
- [ ] When all required checks succeed and no exam qualifies, display the exact primary message **No exam available right now**.
- [ ] When discovery fails, or no eligible choice is known and one or more required checks fail, display **Unable to check exam availability** with Retry. Do not claim a verified empty result.
- [ ] With partial failure, retain independently verified eligible choices and show an accessible explanation and Retry for incomplete availability checks. Failed or unknown choices are not selectable.
- [ ] Manual refresh and Retry check availability again. Recover to either verified eligible choices or the verified empty state without starting an attempt or discarding retained work.
- [ ] Preserve schedule/enrollment/attempt identity distinctions, existing authentication handling, Unknown metadata labels, keyboard selection, and accessible status announcements. Ignore late initial-load or retry responses after a newer refresh, sign-out, or disposal.
- [ ] Align mock none, late, waiting, several-choice, and inProgress scenarios with authoritative visibility. A persisted closed mock schedule is hidden without resetting or deleting storage; none demonstrates no currently eligible exam.
- [ ] Add existing UI/controller integration tests with mocked HTTP discovery and entry responses for eligible and terminal states, initial loading, pagination, fully empty results, discovery failure, all-check failure, eligible-plus-failed and ineligible-plus-failed results, Retry, stale responses, and permitted resumption. Add focused reducer tests only where useful.
- [ ] Run type checking, relevant tests, package boundaries and boundary fixtures, UI sync integrity, build, and the existing contract gate where prerequisites are available. Record actual results and blockers. Update impacted existing tests without weakening authority checks.

## Scope and testing

Use the feature's source spec in the parent effort directory. The primary seam approved by the user is the existing exam-day UI/controller integration with mocked HTTP responses; reuse provider-backed entry cases and mock scenario coverage. Test externally visible choices, messages, requests, and preserved identities rather than private call order.

Keep HTTP in renderer adapters, asynchronous coordination in the controller, and state transitions in the reducer. No separate prefactoring ticket is needed; any small preparatory extraction belongs inside this complete slice. Do not change backend production code, entry policy, signed admission, device prerequisites, native restrictions, saved-answer protocols, or synchronized UI primitives. Availability reads cannot create replacement attempts, alter deadlines, or clear saved work.

## Comments

- 2026-11-08: Published using the to-tickets skill after the user approved the three-ticket breakdown and blocking edges. Publication does not indicate implementation or verification has completed.
