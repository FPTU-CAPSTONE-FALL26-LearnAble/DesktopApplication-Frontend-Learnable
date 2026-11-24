# 02: Keep confirmation choices current

**What to build:** While a student views confirmation, eligibility refresh removes exams that become unavailable, keeps other verified choices usable, and explains partial failures. Selection and accessible focus remain predictable as choices change.

**Blocked by:** 01: Verify availability before showing confirmation.

**Status:** ready-for-agent

## Acceptance criteria

- [ ] Recheck authoritative eligibility at the existing five-second polling cadence while confirmation is open. Keep poll cycles serial without accumulating overlapping refresh requests.
- [ ] Remove an exam when the server reports it unavailable for entry or resume. If other eligible choices remain, retain them; if all checks succeed and none remain, display **No exam available right now**.
- [ ] Preserve the selected schedule across refresh and reordered results while it remains eligible. If it disappears, apply existing selection behavior to remaining eligible choices and move focus sensibly if the focused control was removed.
- [ ] If a recheck fails, remove that schedule's current eligibility assurance instead of treating the failure as definitive closure. Keep independently verified eligible choices and expose an accessible incomplete-check warning with Retry. If no verified choice remains and any required check failed, show **Unable to check exam availability** rather than the verified empty state.
- [ ] Manual refresh and Retry cooperate with automatic refresh, recover uncertainty, and do not start admission or create attempts.
- [ ] Stop or invalidate confirmation polling when the student leaves confirmation, signs out, or the controller is disposed. Older in-flight responses cannot restore removed choices, overwrite a newer refresh, or affect a different authenticated flow.
- [ ] Preserve the existing downstream selected-exam polling and admission behavior. Availability refresh must not replace attempt identity, alter deadlines, discard pending work, or release restrictions.
- [ ] Add UI/controller integration tests using fake time for closure of the selected exam, closure of the last exam, surviving alternatives, selection across reordering, partial failures and recovery, slow reads, stale responses, cleanup, keyboard focus, and accessible status changes.
- [ ] Exercise dynamic availability changes through existing mock HTTP scenarios, including a persisted schedule crossing the mock cutoff; do not require clearing mock storage to make the screen correct.
- [ ] Run relevant regression tests and type checking plus package-boundary and UI sync checks. Record actual results; include this slice in the full regression/build/contract verification before feature acceptance.

## Scope and testing

Use the feature's source spec in the parent effort directory. Build on Ticket 01's authoritative availability outcomes and error states. Tests use the approved existing UI/controller seam and mocked HTTP responses, with focused reducer coverage only when helpful.

This ticket can proceed independently of Ticket 03 after Ticket 01 is complete. Preserve renderer HTTP ownership, pure reducer decisions, signed-admission and local-readiness boundaries, backend-defined policy, and retained attempt data. Do not edit backend production code or synchronized UI primitives. Do not infer eligibility from the displayed shift range.

## Comments

- 2026-11-08: Published using the to-tickets skill after the user approved the three-ticket breakdown and blocking edges. Publication does not indicate implementation or verification has completed.
