# Remove the schema-v1 signed pipeline

Accepted 2026-11-24. Supersedes [ADR 0004](0004-verify-signed-exam-authority-in-main.md) in full. It also amends [ADR 0011](0011-keep-lockdown-audit-local-without-backend-ingestion.md): the audit upload client is deleted, not kept. It finishes what ADRs [0006](0006-main-reads-existing-backend-and-owns-local-schedule-policy.md) to [0009](0009-no-staff-authorization-without-backend-support.md) and 0011 started.

ADRs 0006–0011 stopped relying on backend-signed authority for real schedules. They still kept the "schema v1" path alive for a development fixture:
- signed policy, admission, session status and submission receipts;
- staff resume and exit codes;
- an audit upload client.

That path could only ever talk to `fixtures/policy-service` and the in-memory ingestion fixture. Packaged builds pinned no keys, so in production it was unreachable. It still cost a second exam player, a second admission route, signed-document verification, staff authorization and about 3,400 lines of tests and fixtures. Each one had to keep passing on every change.

Two approaches were considered: (a) delete the v1 path and keep only the main-owned schedule path, (b) keep it as a tested contract for a future backend. We choose (a). A backend that later signs documents will not match a contract designed without it. Git history is a better archive than live code.

## What was removed

- **Renderer** (commit `fbc3c14`):
  - the fixture policy service, staff issuer and their scripts;
  - the legacy exam player, with its autosave queue, submission controller and IndexedDB attempt storage;
  - the `/preflight` route;
  - staff code entry;
  - signed-status polling.
- **Main, preload and contracts** (commit `f0b9b16`):
  - signed-document verification and staff authorization;
  - the test keys;
  - the IPC channels for presented admission, submission and status, staff resume, staff exit and the renderer-reported admission failure.

  Preflight builds only the local schedule policy. A main-only `rules` port lets an institution, or a test, layer rules on top.
- **Audit delivery** (commit `d34ce65`):
  - the uploader, the ingestion fixture and its contract;
  - `AuditUploadStatus`;
  - the store's acknowledgement cursor.

  The local audit itself is unchanged.

## Consequences

- There is one way into an exam: main reviews the schedule, arms the restrictions, starts or reads the attempt itself, polls it, and confirms the receipt by its own read. The renderer only asks.
- Tests build sessions through the real schedule path (`src/main/lockdown/test-bridge.ts`). Policy variations go through the `rules` port, not signed fixtures.
- `npm run check:boundaries` still rejects enrollment and exam-session routes in production source.
- Adding signed authority later means designing it with the backend, then writing a new ADR. Do not restore the old code.
