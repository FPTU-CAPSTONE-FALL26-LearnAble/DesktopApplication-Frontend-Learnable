# 17: Review pre-flight by schedule with a main-owned local policy

**What to build:** A student can select a real schedule and review the exam rules and device readiness before restrictions are armed. Main builds the policy itself and confirms eligibility from the existing backend entry status.

**Blocked by:** [02](02-signed-policy-and-preflight.md)

**Status:** ready-for-agent

**Source:** [Backend integration and delivery gates](../spec.md#backend-integration-and-delivery-gates)

- [ ] Use the selected schedule identity even when discovery has no enrollment ID. Read the existing entry status for that schedule through main and take the enrollment identity from it; require a state that permits review (waiting for open, ready to start or in progress) and show a clear refusal otherwise.
- [ ] Main builds a versioned local policy for the schedule from a fixed default (readiness requirements, clipboard rules, empty navigation and forbidden-application lists until an institution supplies them). It is main's own data, never renderer-supplied and never presented as backend-signed. Fixture mode keeps its signed path and trust isolation.
- [ ] Show required and optional readiness outcomes accessibly. Camera and audio readiness stay local. Reject expired, wrong-scope and renderer-supplied policies, and reuse each pre-flight only once.
- [ ] Remove the backend policy-retrieval path, its route, its contract export and its key-injection test hooks from the desktop. Record the weaker trust model in an ADR.
- [ ] Demonstrate the flow against the existing backend test host: a schedule with no enrollment ID in discovery, an ineligible student and a valid review outside lockdown.

## Comments

- 2026-11-09. Published after the user approved the backend integration breakdown. This entry records planned work and acceptance criteria.

- 2026-11-12 implementation. Backend: `GET /me/exam-schedules/{scheduleId}/exam-policy` signs a version-2 policy (schedule, enrollment, candidate bindings; <=300 s) with Ed25519 (BouncyCastle, key from `ExamPolicy` settings, 503 when unset) after the entry-status eligibility decision. Desktop: policy schema v2 and scope union, main verifies scope kind, expiry and pinned keys, new `#/schedules/:scheduleId/policy` review route linked from schedule selection, typed refusal messages. v2 policies cannot arm lockdown (ticket 18). `npm run test:contract:policy` passes against a fresh backend export; `npm run check` 1055 tests passed. Review notes: enrollment is carried in the signed payload but cannot be compared client-side (discovery has none); policy content is a fixed default pending staff configuration; pre-open review (WaitingForOpen) is a product choice to confirm; CanonicalJson assumes ASCII/GUID strings. Manual NVDA checks not performed.

- 2026-11-13. Revised after the decision that the backend cannot be changed. The backend offers no policy, admission, receipt-signing, status-signing, staff or audit-ingestion endpoints, so signed server evidence is unavailable. Main instead makes the authenticated HTTPS calls itself (see the new ADR) so the renderer cannot supply forged results. This is a weaker guarantee than backend-signed evidence and the ADR must say so.

- 2026-11-13. The earlier implementation above relied on backend endpoints that were then reverted (backend `main`, revert commits after `e89f7f7`). Its desktop code (schedule policy retrieval, signed schedule admission, lockdown header, `test:contract:policy` and `test:contract:admission`) is superseded and is to be removed by this ticket. Do not treat the earlier checkmarks as acceptance of the revised criteria.

- 2026-11-13 implementation (revised criteria). Main reads entry status and `/auth/me` itself through `createScheduleSource` (HTTPS only, vault token, no redirects) and builds the local default policy in `createPreflight.prepareSchedule`; the renderer names only the schedule and receives a typed refusal. Backend policy retrieval, the `policy` contract export and fixtures, the schedule-signature path and `test:contract:policy` are removed; the fixture exam keeps its signed path. ADR 0006 records the weaker trust. Tests: `schedule-review.test.ts` (main seam) and `schedule-source.contract.test.ts` (replays backend-exported entry cases via `test:contract:entry`). Not done: a live run against the backend test host for the three scenarios (the host is in-process .NET; coverage comes from the exported entry cases), NVDA checks, and ticket 18's rework of schedule admission (`schedule-admission.test.ts` removed because it signed a backend schedule policy; lockdown still contains the version-2 admission handling for ticket 18 to replace). Dev builds need an absolute HTTPS `VITE_API_BASE_URL` for main; the relative default leaves review unavailable.
