import { z } from "zod";
import type { ActivityEvent, ActivityEventType } from "@shared/domain/activity";

const id = z.string().uuid();
const instant = z.string().datetime({ offset: true });
const eventSchema = z.object({
  clientEventId: id,
  sequenceNumber: z.number().int().positive(),
  eventType: z.string().min(1).max(60).transform(type => type as ActivityEventType),
  occurredAt: instant,
  clientElapsedMs: z.number().int().nonnegative(),
  metadata: z.record(z.string()),
}).strict();
const sessionSchema = z.object({
  clientSessionId: id,
  clientStartedAt: instant,
  /** Known once the exam service registered the session; events wait here until then. */
  sessionId: id.nullable(),
  nextSequence: z.number().int().positive(),
  pending: z.array(eventSchema),
}).strict();
const recordSchema = z.object({
  version: z.literal(1), candidateId: z.string().min(1), attemptId: id,
  /** After this the exam service refuses uploads; known from any registered session. */
  uploadDeadlineAt: instant.nullable(),
  sessions: z.array(sessionSchema),
}).strict();

export type OutboxSession = z.infer<typeof sessionSchema> & { pending: ActivityEvent[] };
export type ActivityOutboxRecord = Omit<z.infer<typeof recordSchema>, "sessions"> & { sessions: OutboxSession[] };

/** The events of one attempt not yet confirmed by the exam service, kept so a restart or outage loses nothing. */
export interface ActivityOutboxStorage {
  read(): ActivityOutboxRecord | null;
  write(record: ActivityOutboxRecord): void;
  remove(): void;
}

/**
 * Oldest events are dropped beyond this, so a long outage cannot fill local storage. The exam service then reports the
 * gap in the sequence numbers itself (`missingRanges`), which is the honest outcome.
 */
export const OUTBOX_MAX_EVENTS = 3000;

/** Per candidate and attempt, apart from answer and submission records. A record that fails validation is discarded. */
export function createActivityOutbox(candidateId: string, attemptId: string,
  storage: Pick<Storage, "getItem" | "setItem" | "removeItem"> = window.localStorage): ActivityOutboxStorage {
  const key = `learnable.exam.activity.v1:${JSON.stringify([candidateId, attemptId])}`;
  return {
    read() {
      const raw = storage.getItem(key);
      if (raw === null) return null;
      try {
        const record = recordSchema.parse(JSON.parse(raw)) as ActivityOutboxRecord;
        if (record.candidateId === candidateId && record.attemptId === attemptId) return record;
      } catch { /* Unreadable: start over rather than block the exam. */ }
      storage.removeItem(key);
      return null;
    },
    write(record) { storage.setItem(key, JSON.stringify(record)); },
    remove() { storage.removeItem(key); },
  };
}

/** Drops the oldest pending events across sessions until at most `max` remain. */
export function trimOutbox(record: ActivityOutboxRecord, max = OUTBOX_MAX_EVENTS): void {
  let excess = record.sessions.reduce((count, session) => count + session.pending.length, 0) - max;
  for (const session of record.sessions) {
    if (excess <= 0) return;
    const removed = Math.min(excess, session.pending.length);
    session.pending.splice(0, removed);
    excess -= removed;
  }
}
