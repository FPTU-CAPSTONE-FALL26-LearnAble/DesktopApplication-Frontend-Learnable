# 04: Verified submission and interrupted-attempt recovery

**What to build:** A student can submit normally or recover an interrupted attempt without losing durable work, duplicating submission or treating an exit as successful completion.

**Blocked by:** 03: Protected admission and fullscreen session.

**Status:** ready-for-agent

**Source:** [Accepted feature spec](../spec.md). Read its accepted decisions, glossary and linked ADRs before implementation. Preserve the confirmed public-behavior testing approach and safe-demo security boundary.

- [x] Integrate the existing exam-player autosave queue, durable intent, final-answer flushing and receipt reconciliation instead of replacing them with a parallel submission system.
- [x] Replace authority in bare renderer exam-submitted assertions with main verification of signed receipt evidence matching the admitted exam/candidate/attempt and policy.
- [x] Release normally only after verified acknowledged submission. Expiry disables editing and starts durable submission, but expiry, staff/emergency exit and watchdog/demo timeout never create a successful-submission claim.
- [x] Retain the final revision when an older save is in flight; reconcile a lost response and repeated submission without duplicate finalization.
- [x] On reload/restart recover the same attempt identity, durable local work, pending saves and submission state; reconcile authoritative admission/deadline/submission before any re-entry enables editing.
- [x] Do not reset the assigned deadline or continue editing after expiry/submission. Explain that forced termination may lose unsaved in-memory edits while preserving already-durable work.
- [x] Emergency release remains bounded even with hung saves/backend requests; release does not delete answers or falsely mark them saved.
- [x] Deliver signed receipt/status contract integration and development service fixtures, clearly separating them from unimplemented production signing support.
- [x] Extend existing exam-route/persistence integration tests for final revision, pending/acknowledged recovery, ambiguous response, forged receipts and repeated cleanup; verify a forced Windows restart/recovery scenario.

## Comments

- 2026-11-04: Published after the user approved the 15-ticket breakdown and blocking edges. Ready-for-agent denotes triage readiness; start only after the listed blockers are complete. No implementation or runtime acceptance is implied by this publication.


- 2026-11-12 audit (commits fe3cc96, 2d795a9): 7 of 9 criteria ticked, based on code reading plus a fresh run (81 files / 765 tests passed, `tsc -b` clean). Main checks the signed receipt in `presentSubmission` (`src/main/lockdown/coordinator.ts`) and releases only with reason `verified-submission`. The tests reject forged, untrusted, wrong-purpose and wrong-binding receipts, and cleanup runs only once. Expiry suspends with `deadline-expired`, and a receipt that arrives after an emergency exit can't change the release reason. The existing autosave queue and submission controller are reused (older-save/newer-revision, lost-response and duplicate-submit tests pass). Restart keeps editing locked until reconciliation finishes. The recovery copy warns that unsaved in-memory edits may be lost. The fixture README separates the development issuer from production, and production trust stays empty.
  - Left open (criterion 7): main-side release is bounded (separate receipt budget; emergency exit works after that budget is used up), and sign-out doesn't clear the answer journal. But no renderer test yet proves that an emergency release during a hung save keeps the answers and doesn't show them as saved.
  - Left open (criterion 9): the route and persistence tests are in place, but the forced Windows restart (`scripts/verify-submission-restart.mjs`) has no recorded pass. Twelve leftover profiles in `out/submission-restart-*` from 2026-11-09 show it was run, but not whether it passed. Re-run it and record the result here.

- 2026-11-12 follow-up: both open criteria closed; 9 of 9 ticked.
  - Criterion 7: new test in `ExamRoute.integration.test.tsx`, "emergency release during a hung save keeps the durable answer unsynced and never claims saved or submitted". The service never answers the save, then answering authority is removed as main does on emergency exit. The test checks that the answer stays in IndexedDB as `synced: 0` (also after unmount), that the save status doesn't say "saved", that no submitted heading or announcement appears, that no submission record is marked submitted, and that no submit or receipt request is sent. The exam-taking folder passes (13 files / 170 tests) and `tsc -b` is clean.
  - Criterion 9: `npm run build:watchdog` then `node scripts/verify-submission-restart.mjs` passed on Windows 11 (this machine), exit 0, log in `out/submission-restart-2026-11-12.log`. Covered: durable pending answer and submission intent survive a forced process stop; restart recovers the original attempt and deadline under a new lockdown; exactly one submission POST despite the lost response; signed release; terminal recovery on a further restart. Development fixture and synthetic data only. No packaged build, NVDA or production backend was involved.
