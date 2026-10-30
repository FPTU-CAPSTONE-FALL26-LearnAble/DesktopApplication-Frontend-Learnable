import { z } from "zod";
import type { ExamSession, ExamQuestion } from "../domain/exam";
export const examSessionSchema = z.object({
  sessionId: z.string(),
  examName: z.string(),
  durationMinutes: z.number(),
  /** ISO — timer đếm ngược tới mốc này, không tự đếm phút trên client */
  endsAt: z.string(),
}) satisfies z.ZodType<ExamSession>;

export const examOptionSchema = z.object({
  id: z.string(),
  letter: z.string(),
  text: z.string(),
});

export const examQuestionSchema = z.object({
  id: z.string(),
  stem: z.string(),
  stemLang: z.string().optional(),
  options: z.array(examOptionSchema),
}) satisfies z.ZodType<ExamQuestion>;

export const questionsResponseSchema = z.object({
  questions: z.array(examQuestionSchema),
});

export const saveAnswerResponseSchema = z.object({ saved: z.literal(true) });

export const submitResponseSchema = z.object({ submittedAt: z.string() });
