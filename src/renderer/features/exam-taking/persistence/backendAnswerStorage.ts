import { z } from "zod";
import { answerPayloadSchema, CODING_SOURCE_MAX, ESSAY_TEXT_MAX } from "@shared/contracts/attempt";
import type { AnswerPayload } from "@shared/domain/attempt";
import { openAnswerStorage } from "@/lib/autosave/answerStorage";

const revision = z.number().int().safe().nonnegative();
const id = z.string().uuid();
/** A whole selection in the exam service's canonical order. An empty selection is an unanswered question. */
const isCanonical = (ids: string[]) => ids.every((option, index) => index === 0 || ids[index - 1] < option);
const selection = z.array(id).refine(isCanonical, "Selection not canonical");
/** A Coding question's program. An empty program is an unanswered question. Its selection is always empty. */
const code = z.object({ sourceCode: z.string().max(CODING_SOURCE_MAX), languageCode: z.string().min(1) }).strict();
/** An Essay question's text, exactly as typed. An empty text is an unanswered question. Its selection is always empty. */
const text = z.string().max(ESSAY_TEXT_MAX);
const accepted = z.object({ revision, selectedOptionIds: selection, code: code.optional(), text: text.optional(), lastOperationId: id.nullable() }).strict();
const draft = z.object({ editId: revision, selectedOptionIds: selection, code: code.optional(), text: text.optional() }).strict();
const pending = z.object({
  editId: revision, operationId: id, baseRevision: revision, revision,
  answer: answerPayloadSchema.refine(answer => answer.kind === "Coding" || answer.kind === "Essay" || isCanonical(answer.selectedOptionIds), "Selection not canonical"),
}).strict();

export type CodeValue = z.infer<typeof code>;
export interface TextValue { text: string }
/** A question's answer as the journal holds it: a selection, a Coding question's program, or an Essay question's text. */
export type AnswerValue = readonly string[] | CodeValue | TextValue;
export const isSelection = (value: AnswerValue): value is readonly string[] => Array.isArray(value);
export const isCode = (value: AnswerValue): value is CodeValue => !isSelection(value) && "sourceCode" in value;
export const isText = (value: AnswerValue): value is TextValue => !isSelection(value) && "text" in value;
interface SideFields { selectedOptionIds: string[]; code?: CodeValue; text?: string }
/** The answer one side of a journal entry holds. */
export const sideValue = (side: SideFields): AnswerValue =>
  side.code ?? (side.text !== undefined ? { text: side.text } : side.selectedOptionIds);
export const payloadValue = (answer: AnswerPayload): AnswerValue =>
  answer.kind === "Coding" ? { sourceCode: answer.sourceCode, languageCode: answer.languageCode }
    : answer.kind === "Essay" ? { text: answer.text } : answer.selectedOptionIds;
/** The fields a journal side stores for an answer. */
export const sideFields = (value: AnswerValue): SideFields =>
  isCode(value) ? { selectedOptionIds: [], code: { ...value } }
    : isText(value) ? { selectedOptionIds: [], text: value.text } : { selectedOptionIds: [...(value as readonly string[])] };
/** Nothing saved: an empty selection, program or text. Whitespace-only text counts as saved here. */
export const isUnanswered = (value: AnswerValue) =>
  isCode(value) ? value.sourceCode === "" : isText(value) ? value.text === "" : (value as readonly string[]).length === 0;
export const sameValue = (a: AnswerValue, b: AnswerValue) => {
  if (isCode(a) || isCode(b)) return isCode(a) && isCode(b) && a.sourceCode === b.sourceCode && a.languageCode === b.languageCode;
  if (isText(a) || isText(b)) return isText(a) && isText(b) && a.text === b.text;
  const x = a as readonly string[], y = b as readonly string[];
  return x.length === y.length && x.every((option, index) => option === y[index]);
};
const recordSchema = z.object({
  version: z.literal(3), candidateId: z.string().min(1), attemptId: id, editSequence: revision,
  questions: z.array(z.object({ questionId: id, accepted, draft: draft.nullable(), pending: pending.nullable() }).strict()),
}).strict().superRefine((record, ctx) => {
  const fail = () => ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Inconsistent answer journal" });
  if (new Set(record.questions.map(q => q.questionId)).size !== record.questions.length) fail();
  const operationIds = record.questions.flatMap(q => q.pending ? [q.pending.operationId] : []);
  if (new Set(operationIds).size !== operationIds.length) fail();
  for (const q of record.questions) {
    if (q.accepted.revision === 0
      ? q.accepted.selectedOptionIds.length || q.accepted.code || q.accepted.text !== undefined || q.accepted.lastOperationId !== null
      : q.accepted.lastOperationId === null) fail();
    // A side holds one kind of answer: a selection, a program or a text.
    if ([q.accepted, q.draft].some(side => side
      && [side.selectedOptionIds.length > 0, side.code !== undefined, side.text !== undefined].filter(Boolean).length > 1)) fail();
    if (q.draft && (q.draft.editId === 0 || q.draft.editId > record.editSequence)) fail();
    if (q.pending && (q.pending.revision !== q.pending.baseRevision + 1 || !q.draft
      || q.pending.editId === 0 || q.pending.editId > q.draft.editId
      || (q.pending.editId === q.draft.editId && !sameValue(payloadValue(q.pending.answer), sideValue(q.draft))))) fail();
  }
});
/**
 * Version 1 held at most one option per question, as `optionId`; its meaning is unchanged as a one-option selection.
 * Version 2 had no essay text, so it is read as version 3 unchanged. A newer record is never downgraded: an older
 * build fails to validate it and asks for recovery instead of misreading it.
 */
function upgrade(value: unknown): unknown {
  if (!value || typeof value !== "object") return value;
  const version = (value as { version?: unknown }).version;
  if (version === 2) return { ...value, version: 3 };
  if (version !== 1) return value;
  const v1 = value as { questions?: unknown };
  const options = (side: unknown) => {
    if (!side || typeof side !== "object" || !("optionId" in side)) return side;
    const { optionId, ...rest } = side as { optionId: unknown };
    return { ...rest, selectedOptionIds: optionId === null ? [] : [optionId] };
  };
  return upgrade({ ...value, version: 2, questions: Array.isArray(v1.questions) ? v1.questions.map(q => q && typeof q === "object"
    ? { ...q, accepted: options((q as { accepted?: unknown }).accepted), draft: options((q as { draft?: unknown }).draft) } : q) : v1.questions });
}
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
      try { return validate(upgrade(JSON.parse(raw))); }
      catch { throw new AnswerRecoveryRequired(); }
    },
    write(record) { storage.setItem(key, JSON.stringify(validate(record))); },
  };
}
