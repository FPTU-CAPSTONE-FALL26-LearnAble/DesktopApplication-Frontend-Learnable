import { z } from "zod";
import { submissionRequestSchema, submissionResultSchema } from "@shared/contracts/attempt";
import type { AttemptSnapshot } from "@shared/domain/attempt";
import { validateSubmissionResult } from "@/api/attempt";

const journalSchema = z.object({ version: z.literal(1), candidateId: z.string().min(1), attemptId: z.string().uuid(),
  deadlineAt: z.string().datetime({ offset: true }), request: submissionRequestSchema,
  result: submissionResultSchema.nullable(),
}).strict();
export type SubmissionJournal = z.infer<typeof journalSchema>;
export interface BackendSubmissionStorage { read(): SubmissionJournal | null; write(record: SubmissionJournal): void }

export function validateSubmissionJournal(value: unknown, candidateId: string, snapshot: AttemptSnapshot): SubmissionJournal {
  const record = journalSchema.parse(value);
  if (record.candidateId !== candidateId || record.attemptId !== snapshot.attemptId
    || Date.parse(record.deadlineAt) !== Date.parse(snapshot.deadlineAt)
    || record.request.finalAnswers.some(a => {
      const question = snapshot.questions.find(q => q.attemptQuestionId === a.attemptQuestionId);
      return question?.questionType !== "Single" || !question.options.some(o => o.optionId === a.answer.selectedOptionIds[0]);
    })) throw new Error("Submission identity changed");
  if (record.result) {
    validateSubmissionResult(record.attemptId, record.deadlineAt, record.request, record.result);
    const manifest = record.result.receipt.answerRevisions;
    if (manifest.length !== snapshot.questions.length || manifest.some(a => !snapshot.questions.some(q => q.attemptQuestionId === a.attemptQuestionId)))
      throw new Error("Invalid receipt manifest");
    if (snapshot.receipt && JSON.stringify(snapshot.receipt) !== JSON.stringify(record.result.receipt)) throw new Error("Receipt changed");
  }
  return record;
}

/** Separate current-format key; never mutates earlier submission or answer records. */
export function createBackendSubmissionStorage(candidateId: string, snapshot: AttemptSnapshot,
  storage: Pick<Storage, "getItem" | "setItem"> = window.localStorage): BackendSubmissionStorage {
  const key = `learnable.exam.submission.v1:${JSON.stringify([candidateId, snapshot.attemptId])}`;
  return {
    read() { const raw = storage.getItem(key); return raw === null ? null : validateSubmissionJournal(JSON.parse(raw), candidateId, snapshot); },
    write(record) { storage.setItem(key, JSON.stringify(validateSubmissionJournal(record, candidateId, snapshot))); },
  };
}
