/**
 * Activity logging consent (backend ActivityConsentController): read the policy for a schedule, then accept it.
 * The exam service refuses to start an attempt without this consent while activity logging is enabled.
 */
import { ApiFailure, request } from "./client";
import { activityConsentSchema, activityPolicySchema } from "@shared/contracts/activity";
import type { ActivityConsent, ActivityPolicy } from "@shared/domain/activity";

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
