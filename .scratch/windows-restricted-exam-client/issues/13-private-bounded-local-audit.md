# 13: Private, bounded local audit history

**What to build:** Students and staff can see honest security logging status while the client durably records a privacy-conscious, bounded history of the lifecycle observations already emitted by each slice.

**Blocked by:** 03: Protected admission and fullscreen session.

**Status:** ready-for-agent

**Source:** [Accepted feature spec](../spec.md). Read its accepted decisions, glossary and linked ADRs before implementation. Preserve the confirmed public-behavior testing approach and safe-demo security boundary.

- [ ] Persist the shared coordinator/native/renderer/watchdog observation stream with event/schema identity, lockdown/session/attempt and policy bindings, source, sequence, UTC, monotonic elapsed time, type, severity and bounded metadata.
- [ ] Cover existing lifecycle/recovery events and support the spec's typed display/process/VM/control/navigation/connectivity/staff/submission events as producers land; do not create artificial dependencies on every control ticket.
- [ ] Exclude keystrokes, clipboard contents, credentials and answer text; redact URL secrets and retain only minimum process-match identity. Distinguish reported observations from confirmed suppression.
- [ ] Handle clock jumps using sequence/monotonic ordering and clock-change records without claiming trusted local wall time or administrator-resistant evidence.
- [ ] Expire demo audit files after seven days and enforce 10,000,000 bytes total including indexes and gap accounting. Evict expired then oldest data, including unuploaded events, and reserve bounded gap-summary space inside the cap.
- [ ] Disclose missing sequence ranges/counts/reasons when possible; total write failure shows degraded logging and later reports known gaps without claiming every gap was durably recorded.
- [ ] Keep attempt/answer persistence independent of audit retention. Storage failure, rotation or flush cannot prevent emergency release or delete student work.
- [ ] Exercise public lifecycle-to-storage outcomes with clock/storage boundaries, privacy attacks, retention/cap pressure and complete-write failures; verify recovery remains available with full/unwritable audit storage.

## Comments

- 2026-11-04: Published after the user approved the 15-ticket breakdown and blocking edges. Ready-for-agent denotes triage readiness; start only after the listed blockers are complete. No implementation or runtime acceptance is implied by this publication.

