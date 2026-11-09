/**
 * API-04 — POST /exam-sessions/start        (bắt đầu phiên thi được xếp lịch)
 * API-05 — GET  /exam-sessions/:id/questions (câu hỏi KHÔNG kèm đáp án đúng)
 * API-06 — PUT  /exam-sessions/:id/answers   (auto-save từng đáp án — FR-06)
 * API-07 — POST /exam-sessions/:id/submit    (nộp bài, chung cuộc — FR-04)
 */
import { request } from "./client";
import { developmentIssuer } from "./admission";
import {
  examSessionSchema,
  questionsResponseSchema,
  saveAnswerResponseSchema,
  submitResponseSchema,
} from "@shared/contracts/exam";
import type { ExamSession, ExamQuestion } from "@shared/domain/exam";
import { serverClock } from "@/lib/time/serverClock";
// Only the isolated development issuer serves synthetic legacy demo sessions.
const fixtureRequest = (demoSession: boolean) => demoSession && developmentIssuer
  ? { baseUrl: developmentIssuer, token: null, signal: AbortSignal.timeout(5000), redirect: "error" as const }
  : {};
export function startExamSession(): Promise<ExamSession> {
  return request("/exam-sessions/start", examSessionSchema, { method: "POST" });
}

/**
 * GET /exam-sessions/:id — phiên đang thi, để vào lại sau crash / tải lại (UC-18).
 * Mới, thuộc hợp đồng ngày thi (Test-Day Implementation Plan §3) — chưa chốt BE.
 */
export async function getExamSession(sessionId: string, demoSession = false): Promise<ExamSession> {
  const sentAt = Date.now();
  const session = await request(`/exam-sessions/${encodeURIComponent(sessionId)}`, examSessionSchema, { cache: "no-store", ...fixtureRequest(demoSession) });
  if (session.serverTime) serverClock.sync(session.serverTime, sentAt, Date.now());
  return session;
}

export function getSessionQuestions(sessionId: string, demoSession = false): Promise<ExamQuestion[]> {
  return request(`/exam-sessions/${sessionId}/questions`, questionsResponseSchema, fixtureRequest(demoSession)).then(
    (r) => r.questions,
  );
}

export function saveAnswer(
  sessionId: string,
  body: { questionId: string; optionId: string; clientTimestamp: string },
  demoSession = false,
): Promise<{ saved: true }> {
  return request(`/exam-sessions/${sessionId}/answers`, saveAnswerResponseSchema, {
    method: "PUT",
    json: body,
    ...fixtureRequest(demoSession),
  });
}

/** Backend must honor this key and expose authoritative submission status for safe recovery. */
export function submitExam(sessionId: string, intentId?: string, demoSession = false): Promise<{ submittedAt: string }> {
  return request(`/exam-sessions/${encodeURIComponent(sessionId)}/submit`, submitResponseSchema, {
    method: "POST", ...fixtureRequest(demoSession), ...(intentId ? { headers: { "Idempotency-Key": intentId } } : {}),
  });
}
