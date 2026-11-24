# Audit ingestion contract (client side, ticket 14)

Status: client implemented against `createIngestionFixture` (`src/main/audit/ingestion-fixture.ts`), an in-memory development stand-in.
No real endpoint exists. The fixture proves the client's behavior, not any backend.

## Wire shape
Schemas live in `src/shared/contracts/audit-ingestion.ts`.

- **Batch**: one lockdown, at most 50 events in local sequence order, plus the device sequence gaps (at most 32) that concern them. `batchId` is a hash of the lockdown and event identities, so a retry of the same slice is the same batch.
- **Acknowledgement**: `batchId`, `lockdownId`, authoritative `receivedAt` (service clock), and per-event `accepted`, `duplicates` and `rejected`. The client ignores an acknowledgement for another batch or lockdown, or naming events it did not send.
- **Errors**: `unauthorized` and `unavailable` are retryable; `forbidden-scope` and `malformed` are permanent, and the affected events are counted as undeliverable instead of retried.

## Client guarantees
- At-least-once delivery with exponential backoff (1 s base, 5 min ceiling, jitter). Duplicates are expected and harmless.
- Progress is a persisted acknowledged-through sequence (`ack.json`, inside the 10,000,000-byte cap via a fixed 1 KiB reserve). A lost watermark only causes a replay.
- Local `utc` is reported as observed. The service stores its own `receivedAt` beside it and never derives one from the other.
- Events recorded before a lockdown exists (for example `Pre-flight`) have no lockdown binding and are counted as undeliverable, not guessed into a scope.
- Eviction or expiry of unacknowledged events is reported as `lostBeforeUpload` and as gap ranges in later batches. It is never presented as delivered.
- Upload never blocks answering, submission or emergency release; `notify()` returns immediately and every failure only changes status.
- The renderer sees counts only (`AuditUploadStatus`), never event contents.

## Required service behavior (future; not built, see [ADR 0011](adr/0011-keep-lockdown-audit-local-without-backend-ingestion.md))
1. Authenticate the credential and bind it to the authorized exam, lockdown, session and attempt. Reject any batch outside that scope. Events recorded before admission carry null session/attempt and are in scope for their lockdown only.
2. Deduplicate by `eventId`; reject a different `eventId` that reuses a stored `sequence` for the same lockdown. Return the original acknowledgement for a replayed `batchId`.
3. Store `receivedAt` separately from client `utc`.
4. Treat reported gaps as a union of ranges. Reviewers distinguish received events, disclosed gaps and unexplained missing sequences. Never present the result as complete or tamper-proof.
5. Scope reviewer access by institution and attempt. Keep retention independent of answer journals and recordings.

## Integration dependencies not yet available
- **Endpoint and transport**: an `AuditIngestionClient` implementation over HTTPS. Not built; `index.ts` creates no uploader, so no upload happens in the app today.
- **Authentication**: a credential provider tied to the admitted attempt (ticket 18). Until then the uploader has nothing to send under.
- **Storage and reviewer access**: none. The backend cannot be changed, so ticket 23 keeps the audit local and reviewers see no events (ADR 0011).
