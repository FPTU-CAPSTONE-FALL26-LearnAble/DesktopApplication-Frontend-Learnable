import { z } from "zod";
import type { AttemptSnapshot } from "../domain/attempt";

const id = z.string().uuid();
const time = z.string().datetime({ offset: true });
const positive = z.number().int().safe().positive();
const revision = z.number().int().safe().nonnegative();
const kind = z.enum(["Single", "Multiple", "Essay", "Coding"]);
const status = z.enum(["Active", "Submitted", "Cancelled"]);
const audio = z.object({ url: z.string().url(), expiresAt: time }).nullable();
const unique = (values: string[]) => new Set(values).size === values.length;
/** Answer-key fields the exam service holds for grading. Unknown fields are ignored, but a value here must never reach a student. */
const answerKeyField = z.null({ message: "Answer key sent to a student" }).optional();
const content = z.string().refine(value => value.trim().length > 0, "Must not be blank");
/**
 * A saved selection, closed because the exam service rejects unknown request fields. An empty selection clears the
 * answer; a multiple-response selection is any distinct subset of the options.
 */
const singleAnswer = z.object({ kind: z.literal("Single"), selectedOptionIds: z.array(id).max(1) }).strict();
const multipleAnswer = z.object({ kind: z.literal("Multiple"), selectedOptionIds: z.array(id).refine(unique, "Duplicate option") }).strict();
export const answerSelectionSchema = z.discriminatedUnion("kind", [singleAnswer, multipleAnswer]);
/** The exam service's Coding source limit, in UTF-16 code units (the same count as `String.length`). */
export const CODING_SOURCE_MAX = 16_384;
const languageCode = z.string().min(1);
/** A saved program. The exam service checks that `languageCode` is one the question allows. */
export const codingAnswerSchema = z.object({ kind: z.literal("Coding"),
  sourceCode: z.string().max(CODING_SOURCE_MAX).refine(source => !source.includes("\u0000"), "NUL in source"), languageCode }).strict();
/** The exam service's essay limit, in UTF-16 code units (the same count as `String.length`). */
export const ESSAY_TEXT_MAX = 100_000;
/** A saved essay, sent exactly as typed. `""` clears it; the word limit is advisory and never checked here. */
export const essayAnswerSchema = z.object({ kind: z.literal("Essay"), text: z.string().max(ESSAY_TEXT_MAX) }).strict();
export const answerPayloadSchema = z.discriminatedUnion("kind", [singleAnswer, multipleAnswer, codingAnswerSchema, essayAnswerSchema]);
export const submissionRequestSchema = z.object({ operationId: id, finalAnswers: z.array(z.object({
  operationId: id, attemptQuestionId: id, baseRevision: revision, revision: positive, answer: answerPayloadSchema,
}).strict()).max(100) }).strict().superRefine((request, ctx) => {
  if (!unique([request.operationId, ...request.finalAnswers.map(a => a.operationId)])
    || !unique(request.finalAnswers.map(a => a.attemptQuestionId))
    || request.finalAnswers.some(a => a.revision !== a.baseRevision + 1)) ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Invalid submission operations" });
});
export const attemptReceiptSchema = z.object({
  receiptId: id, attemptId: id, status: z.literal("Submitted"), reason: z.enum(["Student", "Deadline"]),
  submittedAt: time, finalizedAt: time, deadlineAt: time,
  answerRevisions: z.array(z.object({ attemptQuestionId: id, revision })),
  answerDigest: z.string().regex(/^[a-f0-9]{64}$/), digestVersion: z.literal(1),
}).refine(r => unique(r.answerRevisions.map(a => a.attemptQuestionId)), "Duplicate receipt question");
export const submissionResultSchema = z.object({ receipt: attemptReceiptSchema,
  finalAnswerResults: z.array(z.object({ operationId: id, outcome: z.enum(["Accepted", "AlreadyAccepted", "NotApplied"]),
    acceptedRevision: positive.nullable(), reason: z.string().min(1).nullable() })), serverNow: time,
}).superRefine((result, ctx) => {
  if (!unique(result.finalAnswerResults.map(a => a.operationId)) || result.finalAnswerResults.some(a =>
    a.outcome === "NotApplied" ? a.acceptedRevision !== null || a.reason === null : a.acceptedRevision === null || a.reason !== null))
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Invalid final-answer outcomes" });
});
export const submissionOperationStatusSchema = z.object({ attemptId: id, serverNow: time,
  operations: z.array(z.discriminatedUnion("found", [
    z.object({ operationId: id, found: z.literal(false), operationType: z.null(), acceptedRevision: z.null(), processedAt: z.null() }),
    z.object({ operationId: id, found: z.literal(true), operationType: z.literal("Submit"), acceptedRevision: z.null(), processedAt: time }),
  ])).length(1),
});

export const answerOperationStatusSchema = z.object({
  attemptId: id, serverNow: time,
  operations: z.array(z.discriminatedUnion("found", [
    z.object({ operationId: id, found: z.literal(false), operationType: z.null(), acceptedRevision: z.null(), processedAt: z.null() }),
    z.object({ operationId: id, found: z.literal(true), operationType: z.literal("SaveAnswer"), acceptedRevision: positive, processedAt: time }),
  ])).length(1),
});
export const answerAcknowledgmentSchema = z.object({
  attemptId: id, attemptQuestionId: id, operationId: id, acceptedRevision: positive,
  serverSavedAt: time, serverNow: time, deadlineAt: time, status,
});
const image = z.object({ imageId: id, description: z.string(), displayOrder: z.number().int().safe().nonnegative(),
  width: positive, height: positive, contentType: z.string().min(1), url: z.string().url(), expiresAt: time });
const coding = z.object({
  languageCode, starterCode: z.string(), starterCodes: z.record(languageCode, z.string()),
  inputDescription: z.string(), outputDescription: z.string(), constraints: z.string(),
  cpuSeconds: z.number().positive(), wallSeconds: z.number().positive(), memoryKb: positive,
  examples: z.array(z.object({ input: z.string(), expectedOutput: z.string() })),
});
const scenario = z.object({
  content: z.string().nullable(),
  instructions: z.string().nullable(),
  preserveQuestionOrder: z.boolean(),
  audio,
});
export const attemptSnapshotSchema = z.object({
  attemptId: id, enrollmentId: id, examScheduleId: id, examPaperId: id,
  paperVersion: positive, status, startedAt: time, deadlineAt: time, serverNow: time,
  remainingSeconds: revision, durationMinutes: positive, extraTimeMinutes: revision, snapshotVersion: positive,
  questions: z.array(z.object({
    attemptQuestionId: id, questionType: kind, position: positive, content,
    maxWords: positive.nullable(), audio, referenceAnswer: answerKeyField,
    options: z.array(z.object({ optionId: id, position: positive, label: z.string().min(1), content, audio, isCorrect: answerKeyField })),
    images: z.array(image).nullable().optional(),
    answerFormat: z.enum(["Text", "PlantUml"]).nullable().optional(),
    coding: coding.optional(),
  })).min(1),
  answers: z.array(z.object({
    attemptQuestionId: id,
    answer: z.object({ kind, selectedOptionIds: z.array(id).nullable(), text: z.string().nullable(),
      sourceCode: z.string().optional(), languageCode: languageCode.optional() }),
    revision: positive, lastOperationId: id, serverSavedAt: time,
  })),
  receipt: attemptReceiptSchema.nullable(),
  scenario: scenario.nullable().optional(),
}).superRefine((snapshot, ctx) => {
  const fail = () => ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Inconsistent attempt snapshot" });
  if (!unique(snapshot.questions.map(q => q.attemptQuestionId)) || !unique(snapshot.questions.map(q => String(q.position)))
    || !unique(snapshot.answers.map(a => a.attemptQuestionId)) || Date.parse(snapshot.deadlineAt) <= Date.parse(snapshot.startedAt)) fail();
  for (const q of snapshot.questions) {
    const choice = q.questionType === "Single" || q.questionType === "Multiple";
    if (!unique(q.options.map(o => o.optionId)) || !unique(q.options.map(o => String(o.position)))
      || (choice ? q.options.length < 2 : q.options.length !== 0)
      || (q.questionType !== "Essay" && q.answerFormat != null)
      || (q.questionType === "Coding" ? !q.coding || !Object.hasOwn(q.coding.starterCodes, q.coding.languageCode) : q.coding !== undefined)) fail();
  }
  for (const saved of snapshot.answers) {
    const q = snapshot.questions.find(q => q.attemptQuestionId === saved.attemptQuestionId);
    const selected = saved.answer.selectedOptionIds;
    const { text, sourceCode, languageCode } = saved.answer;
    const code = sourceCode !== undefined || languageCode !== undefined;
    if (!q || saved.answer.kind !== q.questionType) { fail(); continue; }
    const invalid = q.questionType === "Coding"
      // A saved program in a runtime the question allows.
      ? selected !== null || text !== null || sourceCode === undefined || languageCode === undefined
        || !q.coding || !Object.hasOwn(q.coding.starterCodes, languageCode)
      : code || (q.questionType === "Essay"
        ? selected !== null || text === null
        : text !== null || selected === null || !unique(selected)
          || selected.some(option => !q.options.some(o => o.optionId === option))
          || (q.questionType === "Single" && selected.length > 1));
    if (invalid) fail();
  }
  const receipt = snapshot.receipt;
  if ((snapshot.status === "Submitted") !== Boolean(receipt)) fail();
  if (receipt && (receipt.attemptId !== snapshot.attemptId || Date.parse(receipt.deadlineAt) !== Date.parse(snapshot.deadlineAt)
    || receipt.status !== snapshot.status || !unique(receipt.answerRevisions.map(a => a.attemptQuestionId))
    || receipt.answerRevisions.length !== snapshot.questions.length
    || receipt.answerRevisions.some(r => !snapshot.questions.some(q => q.attemptQuestionId === r.attemptQuestionId)
      || r.revision !== (snapshot.answers.find(a => a.attemptQuestionId === r.attemptQuestionId)?.revision ?? 0)))) fail();
}) satisfies z.ZodType<AttemptSnapshot>;
