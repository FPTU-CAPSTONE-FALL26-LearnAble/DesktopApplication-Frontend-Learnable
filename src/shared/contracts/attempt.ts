import { z } from "zod";
import type { AttemptSnapshot } from "../domain/attempt";

const id = z.string().uuid();
const time = z.string().datetime({ offset: true });
const positive = z.number().int().safe().positive();
const revision = z.number().int().safe().nonnegative();
const kind = z.enum(["Single", "Multiple", "Essay"]);
const status = z.enum(["Active", "Submitted", "Cancelled"]);
const audio = z.object({ url: z.string().url(), expiresAt: time }).strict().nullable();
const unique = (values: string[]) => new Set(values).size === values.length;
const content = z.string().refine(value => value.trim().length > 0, "Must not be blank");
export const answerOperationStatusSchema = z.object({
  attemptId: id, serverNow: time,
  operations: z.array(z.discriminatedUnion("found", [
    z.object({ operationId: id, found: z.literal(false), operationType: z.null(), acceptedRevision: z.null(), processedAt: z.null() }).strict(),
    z.object({ operationId: id, found: z.literal(true), operationType: z.literal("SaveAnswer"), acceptedRevision: positive, processedAt: time }).strict(),
  ])).length(1),
}).strict();
export const answerAcknowledgmentSchema = z.object({
  attemptId: id, attemptQuestionId: id, operationId: id, acceptedRevision: positive,
  serverSavedAt: time, serverNow: time, deadlineAt: time, status,
}).strict();
export const attemptSnapshotSchema = z.object({
  attemptId: id, enrollmentId: id, examScheduleId: id, examPaperId: id,
  paperVersion: positive, status, startedAt: time, deadlineAt: time, serverNow: time,
  remainingSeconds: revision, durationMinutes: positive, extraTimeMinutes: revision, snapshotVersion: positive,
  questions: z.array(z.object({
    attemptQuestionId: id, questionType: kind, position: positive, content,
    maxWords: positive.nullable(), audio,
    options: z.array(z.object({ optionId: id, position: positive, label: z.string().min(1), content, audio }).strict()),
  }).strict()).min(1),
  answers: z.array(z.object({
    attemptQuestionId: id,
    answer: z.object({ kind, selectedOptionIds: z.array(id).nullable(), text: z.string().nullable() }).strict(),
    revision: positive, lastOperationId: id, serverSavedAt: time,
  }).strict()),
  receipt: z.object({
    receiptId: id, attemptId: id, status, reason: z.enum(["Student", "Deadline"]),
    submittedAt: time, finalizedAt: time, deadlineAt: time,
    answerRevisions: z.array(z.object({ attemptQuestionId: id, revision }).strict()),
    answerDigest: z.string().min(1), digestVersion: positive,
  }).strict().nullable(),
}).strict().superRefine((snapshot, ctx) => {
  const fail = () => ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Inconsistent attempt snapshot" });
  if (!unique(snapshot.questions.map(q => q.attemptQuestionId)) || !unique(snapshot.questions.map(q => String(q.position)))
    || !unique(snapshot.answers.map(a => a.attemptQuestionId)) || Date.parse(snapshot.deadlineAt) <= Date.parse(snapshot.startedAt)) fail();
  for (const q of snapshot.questions) {
    if (!unique(q.options.map(o => o.optionId)) || !unique(q.options.map(o => String(o.position)))
      || (q.questionType !== "Essay" && q.options.length < 2) || (q.questionType === "Essay" && q.options.length !== 0)) fail();
  }
  for (const saved of snapshot.answers) {
    const q = snapshot.questions.find(q => q.attemptQuestionId === saved.attemptQuestionId);
    const selected = saved.answer.selectedOptionIds;
    if (!q || saved.answer.kind !== q.questionType || (q.questionType === "Essay"
      ? selected !== null || saved.answer.text === null
      : saved.answer.text !== null || selected === null || !unique(selected)
        || selected.some(option => !q.options.some(o => o.optionId === option))
        || (q.questionType === "Single" && selected.length > 1))) fail();
  }
  const receipt = snapshot.receipt;
  if ((snapshot.status === "Submitted") !== Boolean(receipt)) fail();
  if (receipt && (receipt.attemptId !== snapshot.attemptId || Date.parse(receipt.deadlineAt) !== Date.parse(snapshot.deadlineAt)
    || receipt.status !== snapshot.status || !unique(receipt.answerRevisions.map(a => a.attemptQuestionId))
    || receipt.answerRevisions.length !== snapshot.questions.length
    || receipt.answerRevisions.some(r => !snapshot.questions.some(q => q.attemptQuestionId === r.attemptQuestionId)
      || r.revision !== (snapshot.answers.find(a => a.attemptQuestionId === r.attemptQuestionId)?.revision ?? 0)))) fail();
}) satisfies z.ZodType<AttemptSnapshot>;
