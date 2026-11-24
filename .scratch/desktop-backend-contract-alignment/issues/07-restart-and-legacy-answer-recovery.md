# 07: Restore work after restart and migrate old records

Status: ready-for-agent
Blocked by: [06: Recover uncertain saves and revision conflicts](06-uncertain-save-and-conflict-recovery.md)
Source: [Desktop and backend contract alignment spec](../spec.md)

**What to build:** After an app restart or interrupted migration, a student recovers the server's accepted answers together with pending local work, without mixing accounts or attempts.

## Acceptance criteria

- [x] On resume, merge the server snapshot and durable pending-operation journal before declaring the attempt ready for editing.
- [x] An empty local store restores accepted server answers. An older local store must not replace newer accepted server state or silently erase unsent selections.
- [x] Reconcile uncertain pending operations using the behavior delivered by ticket 06 before creating successor operations.
- [x] Introduce non-destructive migration for existing local records. Do not infer numeric accepted revisions from old UUID revisions, reset storage, or replay records into a different attempt.
- [x] Migrate only records whose account, attempt and question association and operation outcomes are verified. Retain ambiguous or invalid records without replay and show a clear recovery problem. Never guess identity mappings or reset the data.
- [x] Manual remapping, export tools and recovery dashboards are outside scope. Verify that an unverifiable record is retained and never sent as an answer under a guessed identity.
- [x] Migration interruption and repeated startup are safe to retry. A successful migration must not duplicate a save or delete newer work.
- [x] Keep original attempt identity and deadline through restart, reauthentication, suspension and emergency restriction release. Those events must not establish server submission.
- [x] Verify empty/stale stores, pending current-format operations, old UUID-based records, wrong-account and wrong-attempt data, invalid records, migration interruption and local-storage failure at the existing persistence seams.
- [x] Verify a resumed desktop view against a backend-produced snapshot after recovery. Editing remains blocked until safe hydration succeeds; production admission requirements stay intact.

## Scope and verification

The first stage supports one active desktop for taking and recovering an attempt. Multiple-device workflows and server-enforced exclusive-device locking are outside scope. This is a supported-use limit, not a guarantee that the existing backend rejects another desktop. Do not add device leases, handover, or concurrent-edit merging.

Follow the source spec's confirmed test seams: desktop HTTP adapters against backend test-host responses, supplemented by existing persistence seams for crash and retry behavior. Each slice includes its own provider/consumer checks and user-visible or controller behavior; testing is not deferred to the final ticket.

Backend changes are limited to test code and test fixtures. Do not change backend production code, DTOs/projections, routes, business rules, authorization, persistence/schema/migrations, project/dependency files, or application/build/deployment configuration. If a required backend capability is absent, report the specific blocker. Do not change the backend or fabricate provider success.

Preserve existing desktop ownership and consume the existing backend contract. Keep production signing, signed unlock authority, new question types and unrelated backend workflows outside this ticket. Test-host verification must not introduce an unsigned production entry path.

## Comments

- 2026-11-06: The user completed the scope interview. Apply the source spec's final scope contract and its stop conditions; no backend production changes or scope expansion are authorized.

- 2026-11-06: Published using the to-tickets skill after the user approved the ten-ticket breakdown and its blocking edges. Ready-for-agent is triage readiness; implementation can start only when this ticket's blockers are complete.

### Acceptance verification — 2026-11-08

- Desktop commit: `98f8a2f` on the existing `feat/windows-restricted-exam-client` branch. Nothing pushed. Pre-existing `.env.example`, `.gitignore`, and `GLOSSARY.md` changes were excluded. Backend source and tests were unchanged.
- Startup merges stale current-format journals with authoritative accepted answers. Pending operations use ticket 06's status lookup and fresh snapshot before any successor is created. Newer unsent drafts survive recovery and storage interruption; a changed server baseline requires explicit conflict confirmation.
- Journal validation rejects duplicate questions/operations, inconsistent numeric revisions/edit sequences, mismatched account/attempt identities and options outside their question. Invalid bytes remain intact and cannot be replayed through recovery.
- Old UUID records have no trustworthy backend operation outcome or numeric accepted revision. They remain unchanged, with a visible recovery problem, rather than being guessed into the current format. Repeated startup, invalid timestamps/questions/revisions, synced/unsent records, and another account/attempt are covered at existing persistence seams. No manual remapping or export tooling was added.
- Hydration blocks editing. Suspended startup cannot send pending work before the route enables answering. Aborted startup ignores late responses so it cannot overwrite newer durable work. Provider-backed resumed-view coverage verifies the accepted selection, original attempt and deadline, and disabled controls during hydration. Production admission and restriction authority are unchanged.
- Final full desktop suite: 632 tests passed across 77 files. Fresh `npm run test:contract:attempt`: backend provider passed and all 100 consumer checks passed against newly produced test-host responses. Typecheck, package boundaries, nine boundary-check tests, UI sync and production/native-watchdog build passed. Sandbox-blocked secure-storage atomic renames and .NET test-host access were verified outside the sandbox; existing jsdom canvas/media and backend analyzer warnings remain.
- Code-review skill: independent Standards and Spec reviews reported zero actionable findings. Test-host HTTP compatibility does not establish packaged native acceptance or production signed admission.
- Logs: `restart-final-tests.log`, `restart-final-contract.log`, and `restart-final-build.log` in the parent effort directory. This ticket and logs remain under the existing `.scratch` ignore rule.

