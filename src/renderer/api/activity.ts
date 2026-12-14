/**
 * Activity logging consent (backend ActivityConsentController): read the policy for a schedule, then accept it.
 * The exam service refuses to start an attempt without this consent while activity logging is enabled.
 */
import { ApiFailure, request } from "./client";
import { ACTIVITY_SCHEMA_VERSION, activityBatchResultSchema, activityConsentSchema, activityPolicySchema, activitySessionSchema }
  from "@shared/contracts/activity";
import type { ActivityBatchResult, ActivityConsent, ActivityEvent, ActivityPolicy, ActivitySession } from "@shared/domain/activity";

const base = (scheduleId: string) => `/me/exam-schedules/${encodeURIComponent(scheduleId)}`;

/** The policy disabled: what an exam service without activity logging means. */
const NOT_OFFERED: ActivityPolicy = {
  enabled: false, policyVersion: "", retentionDays: 0, consentAccepted: false, uploadGraceSeconds: 0,
  maxBatchSize: 0, maxMetadataBytes: 0, flushIntervalSeconds: 0, flushJitterSeconds: 0, eventTypes: [],
};

export async function getActivityPolicy(scheduleId: string, signal?: AbortSignal): Promise<ActivityPolicy> {
  try {
    return await request(`${base(scheduleId)}/activity-policy`, activityPolicySchema, { envelope: true, cache: "no-store", signal });
  } catch (error) {
    // A route that does not exist (no stable code) is an exam service released before activity logging, which also
    // never asks for consent at start. A missing enrollment answers ACTIVITY_NOT_FOUND and stays a failure.
    if (error instanceof ApiFailure && error.detail.kind === "not_found" && !error.detail.code) return NOT_OFFERED;
    throw error;
  }
}

export function acceptActivityConsent(scheduleId: string, policyVersion: string, signal?: AbortSignal): Promise<ActivityConsent> {
  return request(`${base(scheduleId)}/activity-consent`, activityConsentSchema,
    { method: "POST", json: { accepted: true, policyVersion }, envelope: true, cache: "no-store", signal });
}

const attemptBase = (attemptId: string) => `/exam-attempts/${encodeURIComponent(attemptId)}`;

/** Registers one app launch's activity session. Idempotent per `clientSessionId` with the same start time. */
export function createActivitySession(attemptId: string, session: { clientSessionId: string; clientStartedAt: string },
  signal?: AbortSignal): Promise<ActivitySession> {
  return request(`${attemptBase(attemptId)}/activity-sessions`, activitySessionSchema, {
    method: "POST", json: { ...session, schemaVersion: ACTIVITY_SCHEMA_VERSION }, envelope: true, cache: "no-store", signal,
  });
}

/** Uploads 1..100 events of one session. Events already stored with identical content come back as duplicates. */
export function postActivityBatch(attemptId: string, sessionId: string, events: ActivityEvent[], signal?: AbortSignal): Promise<ActivityBatchResult> {
  return request(`${attemptBase(attemptId)}/activities/batch`, activityBatchResultSchema, {
    method: "POST", json: { sessionId, events }, envelope: true, cache: "no-store", signal,
  });
}

/**
 * What to do after an upload failed.
 * `retry`: nothing was decided (outage, server fault, rate limit, unreadable reply); send the same thing again later.
 * `invalid`: these events themselves were refused; sending them again cannot help.
 * `stop`: the exam service takes no more activity for this attempt (window closed, consent missing, expired, limits).
 */
export type ActivityFailure = "retry" | "invalid" | "stop";
const INVALID = new Set(["INVALID_ACTIVITY_BATCH", "INVALID_ACTIVITY_EVENT", "INVALID_ACTIVITY_EVENT_TYPE", "INVALID_ACTIVITY_METADATA",
  "INVALID_ACTIVITY_TIME", "INVALID_ACTIVITY_QUESTION", "ACTIVITY_EVENT_CONFLICT"]);
export function classifyActivityFailure(error: unknown): ActivityFailure {
  if (!(error instanceof ApiFailure)) return "retry";
  const { kind, status, code } = error.detail;
  if (kind === "network" || kind === "parse" || kind === "storage") return "retry";
  if (kind === "server" && (status === undefined || status >= 500 || status === 429)) return "retry";
  if (code && INVALID.has(code)) return "invalid";
  // A refusal of the request's shape without a known code is still about the events, not the attempt.
  if (kind === "validation") return "invalid";
  return "stop";
}
