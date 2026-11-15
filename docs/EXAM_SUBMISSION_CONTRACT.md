# Exam submission and recovery

## Current backend attempt contract

Backend attempts use `POST /api/v1/exam-attempts/{attemptId}/submit` with an immutable durable body:

```json
{ "operationId": "submission-uuid", "finalAnswers": [{ "operationId": "answer-uuid", "attemptQuestionId": "question-uuid", "baseRevision": 0, "revision": 1, "answer": { "kind": "Single", "selectedOptionIds": ["option-uuid"] } }] }
```

The operation ID and entire body are stored in the candidate/attempt-scoped `learnable.exam.submission.v1:` journal before POST. Final answers preserve their durable save identities and revision preconditions. An uncertain predecessor must be recovered before submitting a newer edit. Editing stays closed during submission and recovery.

The backend returns an `ApiResponse<T>` envelope containing `receipt`, `finalAnswerResults`, and `serverNow`. Results distinguish `Accepted`, `AlreadyAccepted`, and `NotApplied`; unapplied selections remain retained locally. Receipt validation checks attempt, deadline, complete question/revision manifest, digest format/version, and each requested operation's outcome. The completed response is persisted before publishing completion.

After response loss or restart, recovery first reads `POST /exam-attempts/{attemptId}/operations/status` and `GET /exam-attempts/{attemptId}`. An unavailable lookup prevents replay. A valid lookup and unchanged attempt identity permit replay of the exact stored body, including for an already-submitted attempt, to retrieve the backend's stored per-answer results. A replay receipt must match the authoritative receipt read during reconciliation. Transient recovery retries are bounded; manual recovery remains available. Failed receipt persistence keeps the attempt locked and the original journal intact.

These ordinary JSON receipts establish attempt outcome only. They never request native restriction release or replace signed authority. Production protected admission and signed unlock remain separate dependencies. Backend test-host responses verify this HTTP contract; packaged Electron/NVDA, PostgreSQL concurrency and production signing are separate acceptance work. Existing legacy records are preserved.

## Legacy provisional session contract

The remaining sections describe the legacy frontend session flow and its development mock. They do not describe the current backend attempt API.

## Existing answer API

`PUT /api/v1/exam-sessions/:sessionId/answers`

```json
{ "questionId": "q17", "optionId": "server-option-b", "clientTimestamp": "2026-10-31T03:00:00.000Z" }
```

Response: `{ "saved": true }`. Each local edit has a unique revision. The queue serializes local commits and network sends, and only marks the acknowledged revision as synced. The revision is local metadata, not a new wire field. Retried saves preserve the original client timestamp. Backend conflict handling must ensure an older retry cannot replace a later accepted selection. This legacy save API does not support clearing; the backend attempt route clears a single-choice answer by saving an empty selection.

## Submit API

`POST /api/v1/exam-sessions/:sessionId/submit`

Header: `Idempotency-Key: <persisted submission intent UUID>`

Response:

```json
{ "submittedAt": "2026-10-31T03:00:00.000Z" }
```

The backend must atomically finalize an authorized candidate/session, reject subsequent answer mutations, and retain the original receipt. Repeating the same intent, including after a dropped response, must return that receipt without another grading/finalization operation. A different key must not create another submission for an already finalized session. The frontend first waits for all answer writes and acknowledgements, then durably records that a POST may have started, then sends the POST.

## Recovery on the existing session endpoint

`GET /api/v1/exam-sessions/:sessionId` returns the existing session fields plus an optional extension:

```json
{ "submission": { "status": "in_progress" } }
```

or:

```json
{ "submission": { "status": "submitted", "submittedAt": "2026-10-31T03:00:00.000Z" } }
```

These examples show only the added field; the response still includes sessionId, examName, durationMinutes and endsAt. Recovery fetches use `cache: no-store`. Status must be authoritative and authorized for the current candidate/session. Receipt timestamps must be valid ISO UTC datetimes.

An omitted extension means **unknown**, not in progress. Legacy payloads still allow a normal attempt with no local submission intent. After an ambiguous POST, unknown status leaves the attempt locked and offers a status retry; it does not trigger a blind POST or produce a receipt. An authoritative submitted status recovers the receipt. An authoritative in-progress status permits retrying the same intent key.

## Deadlines and offline work

The session response may also include `serverTime`, a valid ISO UTC datetime. The frontend synchronizes serverClock around the GET request and anchors elapsed time to a monotonic clock, so moving the local wall clock backwards does not extend an already synchronized attempt. The normal exam-day handoff also synchronizes time from enrollment status. On reload without either source, the client must fall back to local time; authoritative deadline enforcement remains the backend's responsibility. Hiding the remaining-time display does not stop expiry.

The frontend stops answer edits on expiry, retains the pending intent, and retries saving/submission on reconnect and with backoff. A failed save prevents submission. The backend must define acceptance of delayed pre-deadline edits and offline submission; the frontend does not assume that a client timestamp grants deadline exceptions. A rejected save remains visible and pending for examiner assistance.

## Local recovery

Answers use the existing learnable-exam IndexedDB database and answers store, upgraded to version 2. New keys include candidate, session and question identity. A revision comparison and acknowledgement run within one read/write transaction. Existing version-1 rows are retained, but are not assigned to a candidate without ownership verification; affected attempts show a recovery error rather than silently starting empty.

For confirmed developer-owned test data, the development recovery screen offers **Recover my earlier test answers** after displaying the real storage failure and current candidate. This is an explicit development-only action, excluded from production UI. Recovery validates all legacy question/option IDs and timestamps against the loaded exam, then atomically creates candidate-scoped copies and annotates retained original rows with `legacyOwnerId` / `legacyRecoveredAt`. Existing scoped answers take precedence. Copies retain the original client timestamp, get a new revision and remain unsynced until acknowledged through the current authenticated API. Invalid data aborts the transaction without changing the originals. Recovery restarts local initialization without requiring a server restart or deleting IndexedDB. This developer attestation does not replace backend ownership verification for production migration.

Flags, player position, submission intent and receipts use candidate/session-scoped `learnable.exam.attempt.v1:` local-storage entries. Local-storage failure prevents sending an unrecorded submission. A submitted receipt or a pending POST marker keeps the attempt locked on reload. Data is retained after submission; no local cleanup policy is introduced here.

Remaining backend acceptance: idempotency, authoritative status, save conflict handling, deadline/offline policy, and ownership verification for older local attempts. Full Electron/NVDA and packaged acceptance remain part of the later verification phase.
