import { z } from "zod";
import { openExamDatabase } from "@/lib/autosave/answerStorage";

const receipt = z.object({ submittedAt: z.string().datetime() });
export const attemptRecordSchema = z.object({
  version: z.literal(1),
  flags: z.array(z.string()),
  navigation: z.object({ questionId: z.string().nullable(), view: z.enum(["contents", "question", "review"]), filter: z.enum(["all", "unanswered", "flagged"]) }),
  submission: z.discriminatedUnion("status", [
    z.object({ status: z.literal("editing") }),
    z.object({ status: z.literal("pending"), intentId: z.string().min(1), expired: z.boolean(), postStarted: z.boolean() }),
    z.object({ status: z.literal("submitted"), receipt }),
  ]),
});
export type AttemptRecord = z.infer<typeof attemptRecordSchema>;
export type SubmissionReceipt = z.infer<typeof receipt>;
export interface AttemptStorage {
  read(): AttemptRecord;
  write(record: AttemptRecord): void;
  readSubmission?(): Promise<AttemptRecord["submission"] | undefined>;
  writeSubmission?(submission: AttemptRecord["submission"]): Promise<void>;
}
export function emptyAttempt(): AttemptRecord {
  return { version: 1, flags: [], navigation: { questionId: null, view: "contents", filter: "all" }, submission: { status: "editing" } };
}
export function createAttemptStorage(candidateId: string, attemptId: string, storage?: Pick<Storage, "getItem" | "setItem">): AttemptStorage {
  const key = `learnable.exam.attempt.v1:${JSON.stringify([candidateId, attemptId])}`;
  return {
    read() {
      const value = (storage ?? window.localStorage).getItem(key);
      return value === null ? emptyAttempt() : attemptRecordSchema.parse(JSON.parse(value));
    },
    write(record) { (storage ?? window.localStorage).setItem(key, JSON.stringify(attemptRecordSchema.parse(record))); },
  };
}

/** Keep the protected attempt's submission journal in crash-resistant storage. */
export function createProtectedAttemptStorage(candidateId: string, attemptId: string): AttemptStorage {
  const key = [candidateId, attemptId];
  const schema = attemptRecordSchema.shape.submission;
  async function transaction<T>(mode: IDBTransactionMode, request: (store: IDBObjectStore) => IDBRequest<T>) {
    const db = await openExamDatabase();
    try {
      return await new Promise<T>((resolve, reject) => {
        const tx = db.transaction("submissions", mode, { durability: "strict" });
        const result = request(tx.objectStore("submissions"));
        tx.oncomplete = () => resolve(result.result);
        tx.onerror = tx.onabort = () => reject(tx.error ?? new Error("Submission journal transaction failed"));
      });
    } finally { db.close(); }
  }
  return {
    ...createAttemptStorage(candidateId, attemptId),
    async readSubmission() {
      const value: unknown = await transaction("readonly", store => store.get(key));
      return value === undefined ? undefined : schema.parse(value);
    },
    async writeSubmission(submission) {
      await transaction("readwrite", store => store.put(schema.parse(submission), key));
    },
  };
}
