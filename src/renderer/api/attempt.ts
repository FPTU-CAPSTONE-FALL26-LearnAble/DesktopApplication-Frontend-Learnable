import { ApiFailure, request } from "./client";
import { attemptSnapshotSchema, answerAcknowledgmentSchema, answerOperationStatusSchema, submissionRequestSchema, submissionResultSchema, submissionOperationStatusSchema } from "@shared/contracts/attempt";
import type { AttemptSnapshot, AnswerOperation, SubmissionRequest, SubmissionResult } from "@shared/domain/attempt";
import type { PlayerAttempt } from "@shared/domain/exam";
import type { Admission } from "@shared/contracts/lockdown";
import { serverClock } from "@/lib/time/serverClock";

export function validateSubmissionResult(attemptId: string, deadlineAt: string, body: SubmissionRequest, value: unknown): SubmissionResult {
  const parsed = submissionResultSchema.safeParse(value);
  if (!parsed.success) throw new ApiFailure({ kind: "parse" });
  const result = parsed.data;
  if (result.receipt.attemptId !== attemptId || Date.parse(result.receipt.deadlineAt) !== Date.parse(deadlineAt)
    || result.finalAnswerResults.length !== body.finalAnswers.length || body.finalAnswers.some(answer => {
      const outcome = result.finalAnswerResults.find(a => a.operationId === answer.operationId);
      const revision = result.receipt.answerRevisions.find(a => a.attemptQuestionId === answer.attemptQuestionId)?.revision;
      return !outcome || revision === undefined || (outcome.outcome !== "NotApplied"
        && (outcome.acceptedRevision !== answer.revision || revision < answer.revision));
    })) throw new ApiFailure({ kind: "parse" });
  return result;
}

export async function submitAttempt(attemptId: string, deadlineAt: string, body: SubmissionRequest) {
  submissionRequestSchema.parse(body);
  const result = await request(`/exam-attempts/${encodeURIComponent(attemptId)}/submit`, submissionResultSchema,
    { method: "POST", envelope: true, json: body });
  return validateSubmissionResult(attemptId, deadlineAt, body, result);
}

export async function getSubmissionOperationStatus(attemptId: string, operationId: string) {
  const result = await request(`/exam-attempts/${encodeURIComponent(attemptId)}/operations/status`, submissionOperationStatusSchema,
    { method: "POST", envelope: true, cache: "no-store", json: { operationIds: [operationId] } });
  if (result.attemptId !== attemptId || result.operations[0].operationId !== operationId) throw new ApiFailure({ kind: "parse" });
  return result.operations[0];
}

export async function getAnswerOperationStatus(attemptId: string, operationId: string) {
  const result = await request(`/exam-attempts/${encodeURIComponent(attemptId)}/operations/status`,
    answerOperationStatusSchema, { method: "POST", envelope: true, cache: "no-store", json: { operationIds: [operationId] } });
  if (result.attemptId !== attemptId || result.operations[0].operationId !== operationId) throw new ApiFailure({ kind: "parse" });
  return result.operations[0];
}

export async function saveAttemptAnswer(attemptId: string, questionId: string, operation: AnswerOperation) {
  const ack = await request(`/exam-attempts/${encodeURIComponent(attemptId)}/answers/${encodeURIComponent(questionId)}`,
    answerAcknowledgmentSchema, { method: "PUT", envelope: true, json: operation });
  if (ack.attemptId !== attemptId || ack.attemptQuestionId !== questionId || ack.operationId !== operation.operationId
    || ack.acceptedRevision !== operation.revision) throw new ApiFailure({ kind: "parse" });
  return ack;
}

export async function getAttempt(attemptId: string): Promise<AttemptSnapshot> {
  const sentAt = Date.now();
  const snapshot = await request(`/exam-attempts/${encodeURIComponent(attemptId)}`, attemptSnapshotSchema, { envelope: true, cache: "no-store" });
  if (snapshot.attemptId !== attemptId) throw new ApiFailure({ kind: "parse" });
  serverClock.sync(snapshot.serverNow, sentAt, Date.now());
  return snapshot;
}

export interface AttemptEntryOptions {
  recoverFirst?: boolean;
  expectedAttemptId?: string;
  expectedDeadline?: number;
  examName?: string;
}

/** Ordinary HTTP contract. Production callers must establish signed admission first. */
export async function openScheduleAttempt(scheduleId: string, options: AttemptEntryOptions = {}): Promise<PlayerAttempt> {
  const path = `/me/exam-schedules/${encodeURIComponent(scheduleId)}/attempt`;
  const read = async (method: "GET" | "POST") => {
    const snapshot = await request(path, attemptSnapshotSchema, { method, envelope: true, cache: "no-store" });
    if (snapshot.examScheduleId !== scheduleId || (options.expectedAttemptId && snapshot.attemptId !== options.expectedAttemptId)
      || (options.expectedDeadline !== undefined && Date.parse(snapshot.deadlineAt) !== options.expectedDeadline)) throw new ApiFailure({ kind: "parse" });
    return snapshot;
  };
  let located: AttemptSnapshot | undefined;
  if (options.recoverFirst || options.expectedAttemptId) {
    try { located = await read("GET"); }
    catch (error) {
      // Only a definitive absence permits creation. Never replace a signed attempt.
      if (options.expectedAttemptId || !(error instanceof ApiFailure) || error.detail.kind !== "not_found") throw error;
    }
  }
  if (!located) {
    try { located = await read("POST"); }
    catch (error) {
      if (!(error instanceof ApiFailure) || !(error.detail.kind === "network" || error.detail.kind === "parse"
        || (error.detail.kind === "server" && (error.detail.status ?? 0) >= 500))) throw error;
      // Creation may already have committed. This recovery never issues another POST.
      located = await read("GET");
    }
  }
  const snapshot = await getAttempt(located.attemptId);
  if (snapshot.examScheduleId !== scheduleId || Date.parse(snapshot.deadlineAt) !== Date.parse(located.deadlineAt)) throw new ApiFailure({ kind: "parse" });
  return { attemptId: snapshot.attemptId, examName: options.examName ?? "Unknown", durationMinutes: snapshot.durationMinutes, endsAt: snapshot.deadlineAt, serverTime: snapshot.serverNow, attempt: snapshot };
}

/**
 * Opens the attempt a verified schedule admission names. Read-only by construction: it never starts an attempt, so a
 * missing or mismatched snapshot is a refusal, not a prompt to create another attempt.
 */
export async function openAdmittedAttempt(admission: Admission, examName = "Unknown"): Promise<PlayerAttempt> {
  if (!admission.scheduleId || !admission.enrollmentId) throw new ApiFailure({ kind: "parse" });
  const snapshot = await getAttempt(admission.attemptId);
  if (snapshot.attemptId !== admission.attemptId || snapshot.examScheduleId !== admission.scheduleId
    || snapshot.enrollmentId !== admission.enrollmentId || Date.parse(snapshot.deadlineAt) < admission.deadline) throw new ApiFailure({ kind: "parse" });
  return { attemptId: snapshot.attemptId, examName, durationMinutes: snapshot.durationMinutes, endsAt: snapshot.deadlineAt, serverTime: snapshot.serverNow, attempt: snapshot };
}
