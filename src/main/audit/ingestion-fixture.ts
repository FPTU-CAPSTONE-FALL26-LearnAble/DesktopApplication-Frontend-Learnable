import { auditBatchSchema, type AuditBatch, type AuditAck, type AuditIngestionClient } from "@shared/contracts/audit-ingestion";
import type { AuditEvent, AuditGap } from "./store";

/** What a credential entitles its holder to send. Production derives this from the authenticated attempt and institution. */
export interface IngestionGrant { examId: string; lockdownId: string; sessionId?: string; attemptId?: string }
interface Received { event: AuditEvent; receivedAt: number }

/**
 * In-memory stand-in for the not-yet-built backend ingestion service (ticket 23). It is the executable form of the
 * contract: authentication and scoping, idempotent batches, event deduplication, authoritative receipt times and
 * the received/gap distinction staff will see. It is for tests and development only; it proves nothing about a real service.
 */
export function createIngestionFixture(options: { now(): number; authorize(credential: string): IngestionGrant | undefined }) {
  const received = new Map<string, Map<string, Received>>();
  const bySequence = new Map<string, Map<number, string>>();
  const reportedGaps = new Map<string, Map<string, AuditGap>>();
  const acks = new Map<string, AuditAck>();
  let deliveries = 0;

  async function submit(credential: string, input: unknown) {
    deliveries++;
    const grant = options.authorize(credential);
    if (!grant) return { ok: false, error: "unauthorized", retryable: true };
    const parsed = auditBatchSchema.safeParse(input);
    if (!parsed.success) return { ok: false, error: "malformed", retryable: false };
    const batch: AuditBatch = parsed.data;
    // Events recorded before admission carry no session or attempt yet; they are in scope for the lockdown, never for another attempt.
    const inScope = batch.lockdownId === grant.lockdownId && (!grant.sessionId || batch.sessionId === null || batch.sessionId === grant.sessionId) && (!grant.attemptId || batch.attemptId === null || batch.attemptId === grant.attemptId)
      && batch.events.every(e => e.lockdownId === batch.lockdownId && e.sessionId === batch.sessionId && e.attemptId === batch.attemptId);
    if (!inScope) return { ok: false, error: "forbidden-scope", retryable: false };
    // A replayed batch (for example after a lost acknowledgement) gets the original answer, including the original receipt time.
    const prior = acks.get(`${batch.lockdownId}/${batch.batchId}`);
    if (prior) return { ok: true, ack: prior };
    const events = received.get(batch.lockdownId) ?? new Map<string, Received>(), seqs = bySequence.get(batch.lockdownId) ?? new Map<number, string>();
    received.set(batch.lockdownId, events); bySequence.set(batch.lockdownId, seqs);
    const receivedAt = options.now();
    const ack: AuditAck = { batchId: batch.batchId, lockdownId: batch.lockdownId, receivedAt, accepted: [], duplicates: [], rejected: [] };
    for (const event of batch.events) {
      const known = events.get(event.eventId);
      if (known) { ack.duplicates.push(event.eventId); continue; }
      if (seqs.has(event.sequence)) { ack.rejected.push({ eventId: event.eventId, reason: "sequence-conflict" }); continue; }
      events.set(event.eventId, { event, receivedAt }); seqs.set(event.sequence, event.eventId); ack.accepted.push(event.eventId);
    }
    const gapSet = reportedGaps.get(batch.lockdownId) ?? new Map<string, AuditGap>();
    reportedGaps.set(batch.lockdownId, gapSet);
    for (const g of batch.gaps) gapSet.set(`${g.fromSequence}-${g.toSequence}`, g);
    acks.set(`${batch.lockdownId}/${batch.batchId}`, ack);
    return { ok: true, ack };
  }
  const client: AuditIngestionClient = { submit };
  return {
    client,
    /** Total calls, including failed and replayed ones. */
    get deliveries() { return deliveries; },
    /**
     * Scoped reviewer view: records the service holds (with its own receipt time beside the client's reported time),
     * ranges the client disclosed as lost, and sequence numbers that are neither: unexplained gaps in the evidence.
     */
    review(lockdownId: string) {
      const events = [...(received.get(lockdownId)?.values() ?? [])].sort((a, b) => a.event.sequence - b.event.sequence);
      const gaps = [...(reportedGaps.get(lockdownId)?.values() ?? [])];
      const have = new Set(events.map(r => r.event.sequence));
      const explained = (n: number) => gaps.some(g => n >= g.fromSequence && n <= g.toSequence);
      const unexplained: { from: number; to: number }[] = [];
      const first = events[0]?.event.sequence ?? 0, last = events.at(-1)?.event.sequence ?? -1;
      for (let n = first; n <= last; n++) {
        if (have.has(n) || explained(n)) continue;
        const open = unexplained.at(-1);
        if (open && open.to === n - 1) open.to = n; else unexplained.push({ from: n, to: n });
      }
      return {
        received: events.map(r => ({ eventId: r.event.eventId, sequence: r.event.sequence, type: r.event.type, source: r.event.source, reportedUtc: r.event.utc, receivedAt: r.receivedAt })),
        reportedGaps: gaps, unexplained,
      };
    },
  };
}
