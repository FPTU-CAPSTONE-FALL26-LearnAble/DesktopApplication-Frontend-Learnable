import { z } from "zod";
import { openAnswerStorage } from "@/lib/autosave/answerStorage";

const revision = z.number().int().safe().nonnegative();
const id = z.string().uuid();
const accepted = z.object({ revision, optionId: id.nullable(), lastOperationId: id.nullable() }).strict();
/** A draft with no option is a cleared selection. */
const draft = z.object({ editId: revision, optionId: id.nullable() }).strict();
const pending = z.object({
  editId: revision, operationId: id, baseRevision: revision, revision,
  answer: z.object({ kind: z.literal("Single"), selectedOptionIds: z.array(id).max(1) }).strict(),
}).strict();
const recordSchema = z.object({
  version: z.literal(1), candidateId: z.string().min(1), attemptId: id, editSequence: revision,
  questions: z.array(z.object({ questionId: id, accepted, draft: draft.nullable(), pending: pending.nullable() }).strict()),
}).strict().superRefine((record, ctx) => {
  const fail = () => ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Inconsistent answer journal" });
  if (new Set(record.questions.map(q => q.questionId)).size !== record.questions.length) fail();
  const operationIds = record.questions.flatMap(q => q.pending ? [q.pending.operationId] : []);
  if (new Set(operationIds).size !== operationIds.length) fail();
  for (const q of record.questions) {
    if (q.accepted.revision === 0 ? q.accepted.optionId !== null || q.accepted.lastOperationId !== null : q.accepted.lastOperationId === null) fail();
    if (q.draft && (q.draft.editId === 0 || q.draft.editId > record.editSequence)) fail();
    if (q.pending && (q.pending.revision !== q.pending.baseRevision + 1 || !q.draft
      || q.pending.editId === 0 || q.pending.editId > q.draft.editId
      || (q.pending.editId === q.draft.editId && (q.pending.answer.selectedOptionIds[0] ?? null) !== q.draft.optionId))) fail();
  }
});
export type BackendAnswerRecord = z.infer<typeof recordSchema>;
export interface BackendAnswerStorage {
  checkLegacy(): Promise<void>;
  read(): BackendAnswerRecord | null;
  write(record: BackendAnswerRecord): void;
}
export class AnswerRecoveryRequired extends Error {
  constructor() { super("Answer recovery required. Earlier or conflicting answers have been retained. Contact your examiner."); }
}

/** One atomic record contains accepted baselines, immutable operations, and newer local edits. */
export function createBackendAnswerStorage(candidateId: string, attemptId: string,
  storage: Pick<Storage, "getItem" | "setItem"> = window.localStorage): BackendAnswerStorage {
  const key = `learnable.exam.answers.v1:${JSON.stringify([candidateId, attemptId])}`;
  function validate(value: unknown) {
    const parsed = recordSchema.safeParse(value);
    if (!parsed.success || parsed.data.candidateId !== candidateId || parsed.data.attemptId !== attemptId) throw new AnswerRecoveryRequired();
    return parsed.data;
  }
  return {
    async checkLegacy() {
      const legacy = await openAnswerStorage(candidateId, attemptId);
      try { if ((await legacy.read()).length) throw new AnswerRecoveryRequired(); }
      finally { legacy.close(); }
    },
    read() {
      const raw = storage.getItem(key);
      if (raw === null) return null;
      try { return validate(JSON.parse(raw)); }
      catch { throw new AnswerRecoveryRequired(); }
    },
    write(record) { storage.setItem(key, JSON.stringify(validate(record))); },
  };
}
