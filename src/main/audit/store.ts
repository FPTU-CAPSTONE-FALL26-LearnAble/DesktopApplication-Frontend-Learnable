import { randomUUID } from "node:crypto";
import type { SecurityLoggingStatus } from "@shared/contracts/lockdown";

/**
 * Local, bounded, tamperable security audit. It records what the client observed; it never claims
 * a trusted wall clock, administrator-resistant evidence or a complete history. It shares nothing
 * with answer or attempt persistence, and no failure here is allowed to throw into the caller.
 */
export interface AuditFiles {
  list(): { name: string; bytes: number }[];
  read(name: string): string | undefined;
  append(name: string, text: string): void;
  write(name: string, text: string): void;
  remove(name: string): void;
}
export type AuditSource = "main" | "native" | "renderer" | "watchdog";
export type AuditSeverity = "info" | "warning" | "critical";
export interface AuditBindings {
  lockdownId?: string | null; sessionId?: string | null; attemptId?: string | null; policyId?: string | null; policyVersion?: number | null;
}
export interface AuditInput extends AuditBindings {
  type: string; source: AuditSource; severity?: AuditSeverity; metadata?: Record<string, string>;
}
export interface AuditEvent {
  schema: "learnable.security-audit"; schemaVersion: 1; eventId: string;
  lockdownId: string | null; sessionId: string | null; attemptId: string | null; policyId: string | null; policyVersion: number | null;
  source: AuditSource; sequence: number; utc: string; elapsedMs: number; type: string; severity: AuditSeverity;
  /** `confirmed` only when a control reported that it actually suppressed something; otherwise the event is a report. */
  assurance: "reported" | "confirmed";
  metadata?: Record<string, string>;
}
export interface AuditGap { fromSequence: number; toSequence: number; count: number; reason: "expired" | "evicted" | "write-failed" | "mixed" }
export interface AuditOptions {
  now(): number; monotonicNow(): number;
  capBytes?: number; reserveBytes?: number; segmentBytes?: number; retentionMs?: number; maxGaps?: number; clockToleranceMs?: number;
}
export const AUDIT_CAP_BYTES = 10_000_000;
export const AUDIT_RETENTION_MS = 7 * 86_400_000;
const SEGMENT_SPAN_MS = 86_400_000;
const MAX_EVENT_BYTES = 8192;
const INDEX = "index.json", GAPS = "gaps.json", ACK = "ack.json";
const ACK_RESERVE = 1024;
const forbiddenKey = /key|clip|text|answer|password|passwd|token|credential|secret|authorization|cookie|content|body/i;
const confirmed = new Set(["surface.blocked", "navigation.blocked"]);
const worrying = /failed|blocked|detected|unavailable|lost|denied|rejected|timeout|expired|attached|clock/;

/** Strips credentials, query and fragment from anything URL-shaped; other text is only bounded. */
export function sanitizeValue(value: string): string {
  const text = String(value).replace(/[\u0000-\u001f\u007f]/g, " ");
  const redacted = text.replace(/\b[a-z][a-z0-9+.-]*:\/\/[^\s,;"'<>]+/gi, raw => {
    try { const u = new URL(raw); return `${u.protocol}//${u.host}${u.pathname}`; } catch { return "[redacted-url]"; }
  });
  return redacted.length > 200 ? `${redacted.slice(0, 200)}…` : redacted;
}
export function sanitizeMetadata(metadata?: Record<string, string>): Record<string, string> | undefined {
  if (!metadata) return undefined;
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(metadata)) {
    if (Object.keys(out).length >= 16) break;
    if (!/^[A-Za-z][A-Za-z0-9_.-]{0,39}$/.test(key) || forbiddenKey.test(key) || typeof value !== "string") continue;
    out[key] = sanitizeValue(value);
  }
  return Object.keys(out).length ? out : undefined;
}
const severityOf = (type: string): AuditSeverity => /^(emergency-exit|watchdog)/.test(type) || /watchdog-failed|entry-failed/.test(type) ? "critical" : worrying.test(type) ? "warning" : "info";
const bytes = (text: string) => Buffer.byteLength(text, "utf8");
const parse = (text: string | undefined): AuditEvent[] => (text ?? "").split("\n").flatMap(line => {
  if (!line) return [];
  try { return [JSON.parse(line) as AuditEvent]; } catch { return []; }
});

export interface AckState { through: number; receivedAt: number | null; acknowledged: number; undeliverable: number }
interface Segment { name: string; firstSequence: number; createdUtc: number }

export function createAuditStore(files: AuditFiles, options: AuditOptions) {
  const cap = options.capBytes ?? AUDIT_CAP_BYTES, reserve = options.reserveBytes ?? 32_768;
  const segmentBytes = options.segmentBytes ?? 262_144, retention = options.retentionMs ?? AUDIT_RETENTION_MS;
  const maxGaps = options.maxGaps ?? 32, tolerance = options.clockToleranceMs ?? 5000;
  const budget = cap - reserve - ACK_RESERVE;
  const began = options.monotonicNow();
  let segments: Segment[] = [], gaps: AuditGap[] = [];
  const sizes = new Map<string, number>();
  let sequence = 0, active: Segment | undefined;
  let loss: { from: number; to: number; count: number } | undefined;
  let degraded = false, indexDirty = false, gapsDirty = false;
  let last: { wall: number; mono: number } | undefined;
  /** Upload progress. Everything at or below `through` was acknowledged, refused or unattributable; the rest is pending. */
  let ack: AckState = { through: -1, receivedAt: null, acknowledged: 0, undeliverable: 0 };
  let ackDirty = false;

  const total = () => [...sizes.values()].reduce((a, b) => a + b, 0);
  const eventBytes = () => segments.reduce((sum, s) => sum + (sizes.get(s.name) ?? 0), 0);
  function refresh() { try { sizes.clear(); for (const f of files.list()) sizes.set(f.name, f.bytes); } catch { /* Sizes stay as last known. */ } }
  function writeAux(name: string, value: unknown, limit = reserve / 2) {
    const text = JSON.stringify(value);
    if (bytes(text) > limit) throw new Error("Auxiliary audit data exceeds its reserve");
    files.write(name, text); sizes.set(name, bytes(text));
  }
  const flushIndex = () => { try { writeAux(INDEX, segments); indexDirty = false; } catch { indexDirty = true; } };
  const flushGaps = () => { try { writeAux(GAPS, gaps); gapsDirty = false; } catch { gapsDirty = true; } };
  const flushAck = () => { try { writeAux(ACK, ack, ACK_RESERVE); ackDirty = false; } catch { ackDirty = true; } };
  function addGap(gap: AuditGap) {
    gaps.push(gap);
    while (gaps.length > maxGaps) {
      const [a, b] = gaps.splice(0, 2);
      gaps.unshift({ fromSequence: Math.min(a.fromSequence, b.fromSequence), toSequence: Math.max(a.toSequence, b.toSequence), count: a.count + b.count, reason: a.reason === b.reason ? a.reason : "mixed" });
    }
    flushGaps();
  }
  function open() {
    try { refresh(); } catch { return; }
    try { gaps = JSON.parse(files.read(GAPS) ?? "[]") as AuditGap[]; if (!Array.isArray(gaps)) gaps = []; } catch { gaps = []; }
    try { segments = JSON.parse(files.read(INDEX) ?? "[]") as Segment[]; if (!Array.isArray(segments)) segments = []; } catch { segments = []; }
    try {
      const saved = JSON.parse(files.read(ACK) ?? "null") as Partial<AckState> | null;
      if (saved && Number.isSafeInteger(saved.through) && Number.isSafeInteger(saved.acknowledged) && Number.isSafeInteger(saved.undeliverable)) {
        ack = { through: saved.through!, receivedAt: Number.isSafeInteger(saved.receivedAt) ? saved.receivedAt! : null, acknowledged: saved.acknowledged!, undeliverable: saved.undeliverable! };
      }
    } catch { /* A lost watermark only causes a replay, which the service deduplicates. */ }
    // Segments missing from a damaged or stale index are rebuilt from their names; unknown age counts as now.
    const known = new Set(segments.map(s => s.name));
    for (const f of sizes.keys()) {
      const m = /^seg-(\d+)\.jsonl$/.exec(f);
      if (m && !known.has(f)) { segments.push({ name: f, firstSequence: Number(m[1]), createdUtc: options.now() }); indexDirty = true; }
    }
    segments = segments.filter(s => sizes.has(s.name)).sort((a, b) => a.firstSequence - b.firstSequence);
    const tail = segments.at(-1);
    if (tail) {
      const events = parse(files.read(tail.name));
      sequence = (events.at(-1)?.sequence ?? tail.firstSequence - 1) + 1;
    }
    sequence = Math.max(sequence, ...gaps.map(g => g.toSequence + 1));
    expire();
  }
  function evict(segment: Segment, reason: AuditGap["reason"]) {
    const events = parse((() => { try { return files.read(segment.name); } catch { return undefined; } })());
    const next = segments[segments.indexOf(segment) + 1];
    const from = events[0]?.sequence ?? segment.firstSequence, to = events.at(-1)?.sequence ?? (next ? next.firstSequence - 1 : Math.max(from, sequence - 1));
    try { files.remove(segment.name); sizes.delete(segment.name); } catch { throw new Error("Cannot evict audit data"); }
    segments = segments.filter(s => s !== segment);
    if (active === segment) active = undefined;
    addGap({ fromSequence: from, toSequence: to, count: events.length || to - from + 1, reason });
    flushIndex();
  }
  /** A segment is removed only when its newest event is a full retention period old; segments span at most one day. */
  function expire() {
    const now = options.now();
    for (;;) {
      const oldest = segments[0];
      if (!oldest || oldest.createdUtc > now || oldest.createdUtc + retention > now) return;
      const newest = parse(files.read(oldest.name)).at(-1);
      const newestUtc = newest ? Date.parse(newest.utc) : oldest.createdUtc;
      if (Number.isFinite(newestUtc) && newestUtc + retention > now) return;
      evict(oldest, "expired");
    }
  }
  function persist(event: AuditEvent) {
    const line = `${JSON.stringify(event)}\n`, size = bytes(line);
    if (size > MAX_EVENT_BYTES) throw new Error("Event exceeds its bound");
    const now = options.now();
    expire();
    if (active && (sizes.get(active.name) ?? 0) + size > segmentBytes || active && (now - active.createdUtc >= SEGMENT_SPAN_MS || now < active.createdUtc)) active = undefined;
    while (eventBytes() + size > budget && segments.length) evict(segments[0], "evicted");
    if (eventBytes() + size > budget) throw new Error("Event does not fit");
    if (!active) {
      active = { name: `seg-${String(event.sequence).padStart(12, "0")}.jsonl`, firstSequence: event.sequence, createdUtc: now };
      segments.push(active);
      flushIndex();
    }
    files.append(active.name, line);
    sizes.set(active.name, (sizes.get(active.name) ?? 0) + size);
    if (indexDirty) flushIndex();
    if (gapsDirty) flushGaps();
    if (ackDirty) flushAck();
  }
  function noteLoss(seq: number) {
    loss = loss ? { from: loss.from, to: seq, count: loss.count + 1 } : { from: seq, to: seq, count: 1 };
  }
  function build(input: AuditInput): AuditEvent {
    const seq = sequence++;
    const wall = options.now();
    const metadata = sanitizeMetadata(input.metadata);
    return {
      schema: "learnable.security-audit", schemaVersion: 1, eventId: randomUUID(),
      lockdownId: input.lockdownId ?? null, sessionId: input.sessionId ?? null, attemptId: input.attemptId ?? null, policyId: input.policyId ?? null, policyVersion: input.policyVersion ?? null,
      source: input.source, sequence: seq, utc: new Date(Number.isFinite(wall) ? wall : 0).toISOString(), elapsedMs: Math.max(0, options.monotonicNow() - began),
      type: input.type.slice(0, 80), severity: input.severity ?? severityOf(input.type), assurance: confirmed.has(input.type) ? "confirmed" : "reported",
      ...(metadata && { metadata }),
    };
  }
  function write(event: AuditEvent) {
    try {
      persist(event);
      degraded = false;
    } catch {
      degraded = true; refresh(); noteLoss(event.sequence);
      return;
    }
    if (loss) {
      const gap = loss; loss = undefined;
      addGap({ fromSequence: gap.from, toSequence: gap.to, count: gap.count, reason: "write-failed" });
      write(build({ type: "evidence.gap", source: "main", severity: "warning", metadata: { from: String(gap.from), to: String(gap.to), count: String(gap.count), reason: "write-failed" } }));
    }
  }
  open();
  return {
    /** Never throws; a failed write only degrades logging and is disclosed as a gap later. */
    append(input: AuditInput) {
      try {
        const wall = options.now(), mono = options.monotonicNow();
        if (last && Math.abs((wall - last.wall) - (mono - last.mono)) > tolerance) {
          write(build({ ...input, type: "clock.changed", source: "main", severity: "warning", metadata: { deltaMs: String(Math.round((wall - last.wall) - (mono - last.mono))) } }));
        }
        last = { wall, mono };
        write(build(input));
      } catch { degraded = true; }
    },
    status(): SecurityLoggingStatus {
      return { status: degraded ? "degraded" : "recording", unrecordedEvents: loss?.count ?? 0, droppedEvents: gaps.reduce((n, g) => n + g.count, 0) };
    },
    /**
     * The oldest persisted events the service has not acknowledged, in sequence order, plus the gaps that
     * concern them. Evicted events are simply absent; their loss is carried by the gap ranges.
     */
    pending(limit: number): { events: AuditEvent[]; gaps: AuditGap[] } {
      const events: AuditEvent[] = [];
      for (let i = 0; i < segments.length && events.length < limit; i++) {
        const next = segments[i + 1];
        if (next && next.firstSequence - 1 <= ack.through) continue;
        let text: string | undefined;
        try { text = files.read(segments[i].name); } catch { text = undefined; }
        for (const event of parse(text)) if (event.sequence > ack.through && events.length < limit) events.push(event);
      }
      return { events, gaps: gaps.filter(g => g.toSequence > ack.through).map(g => ({ ...g })) };
    },
    /**
     * Records service acknowledgement through a sequence. `acknowledged` counts events the service now holds;
     * `undeliverable` counts events that will never be delivered (refused or not attributable to a lockdown).
     */
    acknowledge(progress: { through: number; receivedAt: number | null; acknowledged: number; undeliverable: number }) {
      if (progress.through <= ack.through) return;
      ack = { through: progress.through, receivedAt: progress.receivedAt ?? ack.receivedAt, acknowledged: ack.acknowledged + progress.acknowledged, undeliverable: ack.undeliverable + progress.undeliverable };
      flushAck();
    },
    /** Counts only. Evicted-before-upload is derived from gap ranges beyond the acknowledged sequence. */
    uploadState() {
      const lost = gaps.reduce((n, g) => n + Math.max(0, Math.min(g.count, g.toSequence - Math.max(g.fromSequence - 1, ack.through))), 0);
      const outstanding = Math.max(0, sequence - 1 - ack.through);
      return { ...ack, lostBeforeUpload: lost, unacknowledged: Math.max(0, outstanding - lost - (loss?.count ?? 0)) };
    },
    /** Read-only view for later upload and tests: persisted events in sequence order plus disclosed gaps. */
    snapshot(): { events: AuditEvent[]; gaps: AuditGap[]; pendingLoss: number; bytes: number } {
      const events = segments.flatMap(s => { try { return parse(files.read(s.name)); } catch { return []; } });
      return { events, gaps: gaps.map(g => ({ ...g })), pendingLoss: loss?.count ?? 0, bytes: total() };
    },
  };
}
