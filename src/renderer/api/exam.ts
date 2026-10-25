import { z } from "zod";
import { request } from "@/api/client";

/**
 * API-04 — POST /exam-sessions/start        (bắt đầu phiên thi được xếp lịch)
 * API-05 — GET  /exam-sessions/:id/questions (câu hỏi KHÔNG kèm đáp án đúng)
 * API-06 — PUT  /exam-sessions/:id/answers   (auto-save từng đáp án — FR-06)
 * API-07 — POST /exam-sessions/:id/submit    (nộp bài, chung cuộc — FR-04)
 */

export const examSessionSchema = z.object({
  sessionId: z.string(),
  examName: z.string(),
  durationMinutes: z.number(),
  /** ISO — timer đếm ngược tới mốc này, không tự đếm phút trên client */
  endsAt: z.string(),
});
export type ExamSession = z.infer<typeof examSessionSchema>;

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
});
export type ExamQuestion = z.infer<typeof examQuestionSchema>;

const questionsResponseSchema = z.object({
  questions: z.array(examQuestionSchema),
});

const saveAnswerResponseSchema = z.object({ saved: z.literal(true) });

const submitResponseSchema = z.object({ submittedAt: z.string() });

export function startExamSession(): Promise<ExamSession> {
  return request("/exam-sessions/start", examSessionSchema, { method: "POST" });
}

/**
 * GET /exam-sessions/:id — phiên đang thi, để vào lại sau crash / tải lại (UC-18).
 * Mới, thuộc hợp đồng ngày thi (Test-Day Implementation Plan §3) — chưa chốt BE.
 */
export function getExamSession(sessionId: string): Promise<ExamSession> {
  return request(`/exam-sessions/${encodeURIComponent(sessionId)}`, examSessionSchema);
}

export function getSessionQuestions(sessionId: string): Promise<ExamQuestion[]> {
  return request(`/exam-sessions/${sessionId}/questions`, questionsResponseSchema).then(
    (r) => r.questions,
  );
}

export function saveAnswer(
  sessionId: string,
  body: { questionId: string; optionId: string; clientTimestamp: string },
): Promise<{ saved: true }> {
  return request(`/exam-sessions/${sessionId}/answers`, saveAnswerResponseSchema, {
    method: "PUT",
    json: body,
  });
}

export function submitExam(sessionId: string): Promise<{ submittedAt: string }> {
  return request(`/exam-sessions/${sessionId}/submit`, submitResponseSchema, { method: "POST" });
}
