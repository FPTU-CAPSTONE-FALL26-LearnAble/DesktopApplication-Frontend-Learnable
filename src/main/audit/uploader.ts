import { createHash } from "node:crypto";
import { auditIngestionResponseSchema, MAX_BATCH_EVENTS, type AuditBatch, type AuditIngestionClient } from "@shared/contracts/audit-ingestion";
import type { AuditUploadStatus } from "@shared/contracts/lockdown";
import type { AuditEvent, createAuditStore } from "./store";

type Store = Pick<ReturnType<typeof createAuditStore>, "pending" | "acknowledge" | "uploadState" | "append">;
export interface AuditUploaderPorts {
  store: Store;
  client: AuditIngestionClient;
  /** Current service credential, or undefined while none is available. Obtained per attempt, never stored here. */
  credential(): Promise<string | undefined> | string | undefined;
  /** Runs `fn` after `ms`; returns a canceller. Injected so retries are deterministic under test. */
  schedule?(fn: () => void, ms: number): () => void;
  random?(): number;
  baseDelayMs?: number;
  maxDelayMs?: number;
  /** A credential lookup or submission that has not settled by then counts as a failed attempt. */
  timeoutMs?: number;
}

const defaultSchedule = (fn: () => void, ms: number) => { const t = setTimeout(fn, ms); t.unref?.(); return () => clearTimeout(t); };
const scopeOf = (e: AuditEvent) => `${e.lockdownId}\u0000${e.sessionId}\u0000${e.attemptId}`;

/**
 * Best-effort, at-least-once delivery of the local audit log. It never blocks anything: callers only `notify()`,
 * and every failure becomes a bounded exponential backoff plus an honest status. Because the service deduplicates
 * by event identity, a lost acknowledgement just means the same events are sent again and acknowledged later.
 */
export function createAuditUploader(ports: AuditUploaderPorts) {
  const schedule = ports.schedule ?? defaultSchedule, random = ports.random ?? Math.random;
  const base = ports.baseDelayMs ?? 1000, ceiling = ports.maxDelayMs ?? 300_000, timeout = ports.timeoutMs ?? 30_000;
  const listeners = new Set<() => void>();
  let running = false, queued = false, cancelRetry: (() => void) | undefined, failures = 0, stopped = false, announcedFailure = false;

  const changed = () => { for (const l of listeners) { try { l(); } catch { /* An observer cannot affect delivery. */ } } };
  const retrying = () => failures > 0;
  function status(): AuditUploadStatus {
    const s = ports.store.uploadState();
    return {
      state: failures > 0 ? "retrying" : s.unacknowledged > 0 ? "pending" : "up-to-date",
      acknowledgedEvents: s.acknowledged, unacknowledgedEvents: s.unacknowledged, lostBeforeUpload: s.lostBeforeUpload, undeliverableEvents: s.undeliverable,
    };
  }
  function note(type: string, event: AuditEvent, reason: string) {
    try { ports.store.append({ type, source: "main", lockdownId: event.lockdownId, sessionId: event.sessionId, attemptId: event.attemptId, policyId: event.policyId, policyVersion: event.policyVersion, severity: "warning", metadata: { reason } }); } catch { /* Logging the failure is best effort. */ }
  }
  function fail(event: AuditEvent | undefined, reason: string, retry = true) {
    failures++;
    if (event && !announcedFailure) { announcedFailure = true; note("upload.failed", event, reason); }
    if (retry && !stopped) {
      const delay = Math.min(ceiling, base * 2 ** Math.min(failures - 1, 30) * (0.8 + 0.4 * random()));
      cancelRetry?.();
      cancelRetry = schedule(() => { cancelRetry = undefined; request(); }, delay);
    }
    changed();
  }

  /** A hung transport must not wedge delivery forever; a late result is ignored. */
  function bounded<T>(work: Promise<T> | T): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const cancel = schedule(() => reject(new Error("timeout")), timeout);
      Promise.resolve(work).then(v => { cancel(); resolve(v); }, e => { cancel(); reject(e); });
    });
  }
  async function drain() {
    for (;;) {
      const { events, gaps } = ports.store.pending(MAX_BATCH_EVENTS);
      const head = events[0];
      if (!head) return;
      // Events that cannot be attributed to a lockdown can never be scoped, so they are disclosed as undeliverable.
      if (!head.lockdownId) {
        let n = 0;
        while (n < events.length && !events[n].lockdownId) n++;
        ports.store.acknowledge({ through: events[n - 1].sequence, receivedAt: null, acknowledged: 0, undeliverable: n });
        changed();
        continue;
      }
      const slice: AuditEvent[] = [];
      for (const e of events) { if (scopeOf(e) !== scopeOf(head)) break; slice.push(e); }
      const first = slice[0].sequence, last = slice.at(-1)!.sequence;
      const batch: AuditBatch = {
        schema: "learnable.audit-batch", schemaVersion: 1,
        batchId: createHash("sha256").update(`${head.lockdownId}:${first}:${last}:${slice.map(e => e.eventId).join(",")}`).digest("hex").slice(0, 32),
        lockdownId: head.lockdownId, sessionId: head.sessionId, attemptId: head.attemptId, events: slice,
        gaps: gaps.filter(g => g.fromSequence <= last),
      };
      let credential: string | undefined;
      try { credential = await bounded(ports.credential()); } catch { credential = undefined; }
      if (!credential) return fail(head, "no-credential");
      let reply;
      try { reply = auditIngestionResponseSchema.safeParse(await bounded(ports.client.submit(credential, batch))); } catch { return fail(head, "unavailable"); }
      if (!reply.success) return fail(head, "invalid-response");
      if (!reply.data.ok) {
        if (reply.data.retryable) return fail(head, reply.data.error);
        // Refused for good (wrong scope or malformed): retrying cannot help, so these events are disclosed as undeliverable.
        ports.store.acknowledge({ through: last, receivedAt: null, acknowledged: 0, undeliverable: slice.length });
        failures = 0; announcedFailure = false;
        // Not for batches that only describe upload problems, or the notice itself would be refused and recorded forever.
        if (slice.some(e => !e.type.startsWith("upload."))) note("upload.rejected", head, reply.data.error);
        changed();
        continue;
      }
      const ack = reply.data.ack, sent = new Map(slice.map(e => [e.eventId, e]));
      const listed = [...ack.accepted, ...ack.duplicates, ...ack.rejected.map(r => r.eventId)];
      // An acknowledgement for a different batch or lockdown, or naming events we did not send, proves nothing.
      if (ack.batchId !== batch.batchId || ack.lockdownId !== batch.lockdownId || listed.some(i => !sent.has(i))) return fail(head, "invalid-response");
      const held = new Set([...ack.accepted, ...ack.duplicates]), refused = new Set(ack.rejected.map(r => r.eventId));
      let through = -1, acknowledged = 0, undeliverable = 0;
      for (const e of slice) {
        if (held.has(e.eventId)) acknowledged++; else if (refused.has(e.eventId)) undeliverable++; else break;
        through = e.sequence;
      }
      if (through < 0) return fail(head, "unacknowledged");
      ports.store.acknowledge({ through, receivedAt: ack.receivedAt, acknowledged, undeliverable });
      // A partial acknowledgement is still a failed delivery: keep escalating backoff and do not announce recovery.
      if (through < last) { changed(); return fail(head, "partial-acknowledgement"); }
      const recovered = announcedFailure;
      failures = 0; announcedFailure = false;
      if (recovered) note("upload.recovered", head, "acknowledged");
      changed();
    }
  }
  async function run() {
    if (running || stopped) { queued = running; return; }
    running = true;
    try { await drain(); } catch { fail(undefined, "internal"); } finally { running = false; }
    if (queued) { queued = false; request(); }
  }
  /** Coalesces bursts of events into one attempt and never runs inside the caller. */
  function request() {
    if (stopped || retrying() && cancelRetry && !running) return;
    if (running) { queued = true; return; }
    queueMicrotask(() => { void run(); });
  }
  return {
    /** Call after recording events. Cheap, synchronous and safe from any path, including emergency release. */
    notify() { request(); },
    status,
    onChange(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    stop() { stopped = true; cancelRetry?.(); cancelRetry = undefined; },
  };
}
