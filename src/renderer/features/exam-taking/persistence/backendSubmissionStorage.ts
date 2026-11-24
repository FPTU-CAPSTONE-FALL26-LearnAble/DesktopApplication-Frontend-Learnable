import { z } from "zod";
import { attemptReceiptSchema, submissionRequestSchema, submissionResultSchema } from "@shared/contracts/attempt";
import type { AttemptSnapshot } from "@shared/domain/attempt";
import { validateSubmissionResult } from "@/api/attempt";

const journalSchema = z.object({ version: z.literal(1), candidateId: z.string().min(1), attemptId: z.string().uuid(),
  deadlineAt: z.string().datetime({ offset: true }), request: submissionRequestSchema.nullable(),
  result: submissionResultSchema.nullable(),
  recoveredReceipt: attemptReceiptSchema.optional(),
}).strict();
export type SubmissionJournal = z.infer<typeof journalSchema>;
export interface BackendSubmissionStorage { read(): SubmissionJournal | null; write(record: SubmissionJournal): void }

export function validateSubmissionJournal(value: unknown, candidateId: string, snapshot: AttemptSnapshot, expectedDeadlineAt = snapshot.deadlineAt): SubmissionJournal {
  const record = journalSchema.parse(value);
  if (record.candidateId !== candidateId || record.attemptId !== snapshot.attemptId
    || Date.parse(record.deadlineAt) !== Date.parse(expectedDeadlineAt)
    || record.request?.finalAnswers.some(a => {
      const question = snapshot.questions.find(q => q.attemptQuestionId === a.attemptQuestionId);
      const answer = a.answer;
      return question?.questionType !== answer.kind || (answer.kind === "Coding"
        ? !question.coding || !Object.hasOwn(question.coding.starterCodes, answer.languageCode)
        : answer.kind !== "Essay" && answer.selectedOptionIds.some(option => !question.options.some(o => o.optionId === option)));
    })) throw new Error("Submission identity changed");
  if (record.result) {
    if (!record.request || record.recoveredReceipt) throw new Error("Invalid submission result");
    validateSubmissionResult(record.attemptId, record.deadlineAt, record.request, record.result);
    const manifest = record.result.receipt.answerRevisions;
    if (manifest.length !== snapshot.questions.length || manifest.some(a => !snapshot.questions.some(q => q.attemptQuestionId === a.attemptQuestionId)))
      throw new Error("Invalid receipt manifest");
    if (snapshot.receipt && JSON.stringify(snapshot.receipt) !== JSON.stringify(record.result.receipt)) throw new Error("Receipt changed");
  }
  if (record.recoveredReceipt) {
    const receipt = record.recoveredReceipt;
    if (record.request || receipt.attemptId !== snapshot.attemptId
      || Date.parse(receipt.deadlineAt) !== Date.parse(expectedDeadlineAt)
      || receipt.answerRevisions.length !== snapshot.questions.length
      || receipt.answerRevisions.some(a => !snapshot.questions.some(q => q.attemptQuestionId === a.attemptQuestionId)
        || a.revision < (snapshot.answers.find(answer => answer.attemptQuestionId === a.attemptQuestionId)?.revision ?? 0))
      || (snapshot.receipt && JSON.stringify(snapshot.receipt) !== JSON.stringify(receipt))) throw new Error("Invalid recovered receipt");
  }
  return record;
}

/** Separate current-format key; never mutates earlier submission or answer records. */
export function createBackendSubmissionStorage(candidateId: string, snapshot: AttemptSnapshot,
  storage: Pick<Storage, "getItem" | "setItem"> = window.localStorage, getDeadlineAt: () => string = () => snapshot.deadlineAt): BackendSubmissionStorage {
  const key = `learnable.exam.submission.v1:${JSON.stringify([candidateId, snapshot.attemptId])}`;
  return {
    read() { const raw = storage.getItem(key); return raw === null ? null : validateSubmissionJournal(JSON.parse(raw), candidateId, snapshot, getDeadlineAt()); },
    write(record) { storage.setItem(key, JSON.stringify(validateSubmissionJournal(record, candidateId, snapshot, getDeadlineAt()))); },
  };
}
