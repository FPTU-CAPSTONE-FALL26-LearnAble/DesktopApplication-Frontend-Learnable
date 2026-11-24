# 14: Reliable audit upload and acknowledgement

**What to build:** Locally recorded supervision evidence reaches the service after interruptions without duplicate received events, while staff can distinguish acknowledged records from evidence gaps.

**Blocked by:** 13: Private, bounded local audit history.

**Status:** implemented against a development fixture; real endpoint, credential and storage remain tickets 18 and 23 ([contract](../../../docs/AUDIT_INGESTION_CONTRACT.md))

**Source:** [Accepted feature spec](../spec.md). Read its accepted decisions, glossary and linked ADRs before implementation. Preserve the confirmed public-behavior testing approach and safe-demo security boundary.

- [x] Upload bounded source-attributed events with acknowledgements and retry/backoff, preserving event identity and local sequence; authenticate and scope batches to the correct exam/lockdown.
- [x] Define the audit ingestion/acknowledgement service contract and development fixture; identify real endpoint/storage/authentication integration dependencies explicitly.
- [x] Deduplicate replayed batches/events and store authoritative server receipt timestamps separately from locally reported occurrence times.
- [x] Keep unacknowledged, acknowledged and evicted/gap states distinguishable; retries after a lost acknowledgement do not multiply received events.
- [x] Continue the seven-day/10 MB policy even when offline, explicitly reporting dropped evidence and never presenting a complete/tamper-proof log.
- [x] Render accessible degraded/upload recovery status without exposing private audit contents; never block answering solely on an upload retry or delay emergency escape for delivery.
- [x] Test disconnect/reconnect, duplicate delivery, lost acknowledgements, malformed/cross-session batches, capped queues and storage/network failure through the lifecycle-to-ingestion boundary.

## Comments

- 2026-11-04: Published after the user approved the 15-ticket breakdown and blocking edges. Ready-for-agent denotes triage readiness; start only after the listed blockers are complete. No implementation or runtime acceptance is implied by this publication.

