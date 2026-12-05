import { z } from "zod";

const sessionRecordSchema = z.object({
  clientRecordingId: z.string().uuid(),
  recordingId: z.string().uuid().nullable(),
  /** The highest segment number handed out; the session's last number when it is closed. */
  lastSequence: z.number().int().nonnegative(),
  /** The exam service holds the last number for this session. */
  completed: z.boolean(),
}).strict();
const recordSchema = z.object({
  version: z.literal(1), candidateId: z.string().min(1), attemptId: z.string().min(1),
  sessions: z.array(sessionRecordSchema),
}).strict();
export type RecordingRecord = z.infer<typeof recordSchema>;
export type SessionRecord = z.infer<typeof sessionRecordSchema>;

export interface RecordingStorage {
  read(): RecordingRecord | null;
  write(record: RecordingRecord): void;
}

/**
 * Per candidate and attempt, kept across launches. Video bytes are never stored: a launch that ends with segments not
 * yet sent loses them, and the exam service reports those numbers as missing. What is kept lets the next launch close
 * the earlier session honestly.
 */
export function createRecordingStorage(candidateId: string, attemptId: string,
  storage: Pick<Storage, "getItem" | "setItem" | "removeItem"> = window.localStorage): RecordingStorage {
  const key = `learnable.exam.recording.v1:${JSON.stringify([candidateId, attemptId])}`;
  return {
    read() {
      const raw = storage.getItem(key);
      if (raw === null) return null;
      try {
        const record = recordSchema.parse(JSON.parse(raw));
        if (record.candidateId === candidateId && record.attemptId === attemptId) return record;
      } catch { /* Unreadable: fall through. */ }
      storage.removeItem(key);
      return null;
    },
    write(record) { storage.setItem(key, JSON.stringify(record)); },
  };
}

