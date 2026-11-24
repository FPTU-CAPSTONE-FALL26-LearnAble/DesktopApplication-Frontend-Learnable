# Keep lockdown audit local without backend ingestion

> **Amended, 2026-11-24.** The upload client and ingestion fixture no longer "stay in the tree": [ADR 0014](0014-remove-the-schema-v1-signed-pipeline.md) removed them. The rest of this decision stands. The old client contract is in git history (`docs/AUDIT_INGESTION_CONTRACT.md` at commit `2fc6cf7`).

Accepted 2026-11-13. Resolves ticket 23. Narrows the audit delivery parts of [ADR 0005](0005-limit-native-controls-and-demo-data-retention.md) and the audit service boundary in the spec for the production build.

The backend has no audit ingestion or scoped review endpoint, its audit log is internal, and it cannot be changed. Three approaches were considered: (a) keep the private bounded local audit and the fixture upload client, (b) a student-initiated export of the local audit for staff, (c) defer until the backend can ingest events. We choose (a).

- **Production build.** Main records the bounded local audit (tickets 13) and creates no uploader, so nothing is sent anywhere. The upload client, its acknowledgement and deduplication logic and the ingestion fixture (ticket 14) stay in the tree as a tested contract (`AUDIT_INGESTION_CONTRACT.md`, now removed; see the amendment above) for the day a real endpoint exists. They are exercised only by tests and the development fixture.
- **What reviewers can see.** Nothing. Lecturers and staff cannot see lockdown audit events, evidence gaps or upload status for any attempt. The exam service does not learn that a lockdown occurred, was suspended or was released.
- **What the student sees.** Security logging status reports only that events are recorded on this device and that the exam service has not received them. The UI never says events were received, acknowledged or sent while no uploader exists.
- **Preserved.** Privacy exclusions (no keystrokes, clipboard, credentials or answer text, redacted URLs, minimal process identity); the seven-day, 10,000,000-byte cap with explicit gap accounting; retention independent of answer journals and recordings; and emergency escape never waiting on audit writes or delivery.

## Accepted limits

- The audit is a local diagnostic record on a student-controlled device. An administrator can alter or delete it, and no third party can rely on it. It is not evidence and not a deterrent that staff can act on.
- Together with [ADR 0009](0009-no-staff-authorization-without-backend-support.md), lockdown is advisory to the service: it cannot be enforced, observed or remotely held by staff.
- (b) was rejected for now: a student-handed export is unauthenticated, unscoped and trivially editable, and adds a data-sharing flow that needs institutional privacy approval.
- Revisit when the backend gains an ingestion endpoint and scoped reviewer access. Then add an HTTPS `AuditIngestionClient` in main using the admitted attempt's sign-in (ADR 0007) and wire the uploader; the service requirements in the contract document apply unchanged.
