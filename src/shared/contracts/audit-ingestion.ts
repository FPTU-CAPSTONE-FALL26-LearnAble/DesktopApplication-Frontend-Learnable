import { z } from "zod";

/**
 * Audit ingestion contract between the desktop client and the (future) backend service.
 * A batch is scoped to one lockdown and carries a bounded slice of the local audit log in local sequence order.
 * The service acknowledges by event identity; `receivedAt` is the service's own clock and is never derived
 * from the locally reported `utc`. Delivery is at-least-once, so the service deduplicates by `eventId`.
 */
export const MAX_BATCH_EVENTS = 50;
export const MAX_BATCH_GAPS = 32;
const id = z.string().min(1).max(128);
const nullableId = id.nullable();
const epoch = z.number().int().safe().nonnegative();

export const auditEventSchema = z.object({
  schema: z.literal("learnable.security-audit"), schemaVersion: z.literal(1), eventId: id,
  lockdownId: nullableId, sessionId: nullableId, attemptId: nullableId, policyId: nullableId, policyVersion: z.number().int().nullable(),
  source: z.enum(["main", "native", "renderer", "watchdog"]), sequence: epoch, utc: z.string().max(40), elapsedMs: z.number().nonnegative(),
  type: z.string().min(1).max(80), severity: z.enum(["info", "warning", "critical"]), assurance: z.enum(["reported", "confirmed"]),
  metadata: z.record(z.string().max(300)).optional(),
}).strict();
export const auditGapSchema = z.object({
  fromSequence: epoch, toSequence: epoch, count: epoch, reason: z.enum(["expired", "evicted", "write-failed", "mixed"]),
}).strict();
export const auditBatchSchema = z.object({
  schema: z.literal("learnable.audit-batch"), schemaVersion: z.literal(1),
  batchId: id, lockdownId: id, sessionId: nullableId, attemptId: nullableId,
  events: z.array(auditEventSchema).min(1).max(MAX_BATCH_EVENTS),
  /** Device sequence ranges the client knows it no longer holds. The service treats them as a union. */
  gaps: z.array(auditGapSchema).max(MAX_BATCH_GAPS),
}).strict();
export const auditAckSchema = z.object({
  batchId: id, lockdownId: id, receivedAt: epoch,
  accepted: z.array(id).max(MAX_BATCH_EVENTS), duplicates: z.array(id).max(MAX_BATCH_EVENTS),
  rejected: z.array(z.object({ eventId: id, reason: z.enum(["sequence-conflict", "invalid"]) }).strict()).max(MAX_BATCH_EVENTS),
}).strict();
export const auditIngestionResponseSchema = z.union([
  z.object({ ok: z.literal(true), ack: auditAckSchema }).strict(),
  z.object({ ok: z.literal(false), error: z.enum(["unauthorized", "forbidden-scope", "malformed", "unavailable"]), retryable: z.boolean() }).strict(),
]);
export type AuditBatch = z.infer<typeof auditBatchSchema>;
export type AuditAck = z.infer<typeof auditAckSchema>;
export type AuditIngestionResponse = z.infer<typeof auditIngestionResponseSchema>;

/** The only operation the client needs from the service. Transport, endpoint and credentials live behind it. */
export interface AuditIngestionClient {
  submit(credential: string, batch: AuditBatch): Promise<unknown>;
}
