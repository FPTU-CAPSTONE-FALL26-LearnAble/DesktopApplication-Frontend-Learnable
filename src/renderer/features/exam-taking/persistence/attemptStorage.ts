import { z } from "zod";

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
export interface AttemptStorage { read(): AttemptRecord; write(record: AttemptRecord): void }
export function emptyAttempt(): AttemptRecord {
  return { version: 1, flags: [], navigation: { questionId: null, view: "contents", filter: "all" }, submission: { status: "editing" } };
}
export function createAttemptStorage(candidateId: string, sessionId: string, storage?: Pick<Storage, "getItem" | "setItem">): AttemptStorage {
  const key = `learnable.exam.attempt.v1:${JSON.stringify([candidateId, sessionId])}`;
  return {
    read() {
      const value = (storage ?? window.localStorage).getItem(key);
      return value === null ? emptyAttempt() : attemptRecordSchema.parse(JSON.parse(value));
    },
    write(record) { (storage ?? window.localStorage).setItem(key, JSON.stringify(attemptRecordSchema.parse(record))); },
  };
}
