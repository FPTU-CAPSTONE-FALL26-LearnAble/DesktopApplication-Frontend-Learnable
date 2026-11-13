/**
 * Legacy exam-session calls served only by the development fixture issuer's synthetic demo.
 * GET  /exam-sessions/:id            session read, to re-enter after a crash or reload (UC-18)
 * GET  /exam-sessions/:id/questions  questions without correct answers
 * PUT  /exam-sessions/:id/answers    autosave one answer (FR-06)
 * POST /exam-sessions/:id/submit     final submission (FR-04)
 * The exam service has no such routes. Without the fixture issuer (every packaged build) these calls
 * refuse before any request leaves the app; real exam schedules use the attempt routes instead.
 */
import { request } from "./client";
import { developmentIssuer } from "./admission";
import {
  fixtureExamSessionSchema,
  questionsResponseSchema,
  saveAnswerResponseSchema,
  submitResponseSchema,
} from "@shared/contracts/exam";
import type { PlayerAttempt, ExamQuestion } from "@shared/domain/exam";
import { serverClock } from "@/lib/time/serverClock";

function fixtureRequest() {
  const baseUrl = developmentIssuer;
  if (!baseUrl) throw new Error("Development issuer disabled");
  return { baseUrl, token: null, signal: AbortSignal.timeout(5000), redirect: "error" as const };
}

export async function getExamSession(sessionId: string): Promise<PlayerAttempt> {
  const sentAt = Date.now();
  const attempt = await request(`/exam-sessions/${encodeURIComponent(sessionId)}`, fixtureExamSessionSchema, { cache: "no-store", ...fixtureRequest() });
  if (attempt.serverTime) serverClock.sync(attempt.serverTime, sentAt, Date.now());
  return attempt;
}

export async function getSessionQuestions(sessionId: string): Promise<ExamQuestion[]> {
  return (await request(`/exam-sessions/${encodeURIComponent(sessionId)}/questions`, questionsResponseSchema, fixtureRequest())).questions;
}

export async function saveAnswer(
  sessionId: string,
  body: { questionId: string; optionId: string; clientTimestamp: string },
): Promise<{ saved: true }> {
  return request(`/exam-sessions/${encodeURIComponent(sessionId)}/answers`, saveAnswerResponseSchema, {
    method: "PUT",
    json: body,
    ...fixtureRequest(),
  });
}

/** The fixture honours this key and exposes authoritative submission status for safe recovery. */
export async function submitExam(sessionId: string, intentId?: string): Promise<{ submittedAt: string }> {
  return request(`/exam-sessions/${encodeURIComponent(sessionId)}/submit`, submitResponseSchema, {
    method: "POST", ...fixtureRequest(), ...(intentId ? { headers: { "Idempotency-Key": intentId } } : {}),
  });
}
