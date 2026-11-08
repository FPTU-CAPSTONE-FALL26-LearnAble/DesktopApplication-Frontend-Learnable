import { z } from "zod";
import type { ExamSession, ExamQuestion } from "../domain/exam";
import { attemptSnapshotSchema } from "./attempt";
export const examSessionSchema = z.object({
  attempt: attemptSnapshotSchema.optional(),
  sessionId: z.string(),
  examName: z.string(),
  durationMinutes: z.number(),
  /** ISO — timer đếm ngược tới mốc này, không tự đếm phút trên client */
  endsAt: z.string(),
  serverTime: z.string().datetime({ offset: true }).optional(),
  submission: z.discriminatedUnion("status", [
    z.object({ status: z.literal("in_progress") }),
    z.object({ status: z.literal("submitted"), submittedAt: z.string().datetime() }),
  ]).optional(),
}) satisfies z.ZodType<ExamSession>;

const nonBlank = z.string().refine((value) => value.trim().length > 0, "Must not be blank");

export const examOptionSchema = z.object({
  id: nonBlank,
  letter: z.string(),
  text: nonBlank,
});

export const examQuestionSchema = z.object({
  id: nonBlank,
  kind: z.literal("single").optional(),
  stem: nonBlank,
  stemLang: z.string().optional(),
  options: z.array(examOptionSchema).min(2).refine(
    (options) => new Set(options.map((option) => option.id)).size === options.length,
    "Option IDs must be unique within a question",
  ),
}) satisfies z.ZodType<ExamQuestion>;

export const questionsResponseSchema = z.object({
  questions: z.array(examQuestionSchema).min(1).refine(
    (questions) => new Set(questions.map((question) => question.id)).size === questions.length,
    "Question IDs must be unique within an attempt",
  ),
});

export const saveAnswerResponseSchema = z.object({ saved: z.literal(true) });

export const submitResponseSchema = z.object({ submittedAt: z.string().datetime() });
