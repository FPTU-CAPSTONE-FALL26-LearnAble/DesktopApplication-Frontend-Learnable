/**
 * Camera recording consent (backend RecordingConsentController): read the policy for a schedule, then accept it.
 * The exam service refuses to start a camera-recorded attempt without this consent.
 */
import { ApiFailure, request } from "./client";
import { recordingConsentSchema, recordingPolicySchema } from "@shared/contracts/recording";
import type { RecordingConsent, RecordingPolicy } from "@shared/domain/recording";

const base = (scheduleId: string) => `/me/exam-schedules/${encodeURIComponent(scheduleId)}`;

/** Recording not required: what an exam service without proctoring means. */
export const RECORDING_NOT_OFFERED: RecordingPolicy = {
  enabled: false, recordingRequired: false, cameraUnavailablePolicy: "Allow", policyVersion: "", retentionDays: 0,
  consentAccepted: false, uploadGraceSeconds: 0, segmentDurationSeconds: 0, uploadJitterMaxSeconds: 0, maxSegmentSizeBytes: 0,
};

export async function getRecordingPolicy(scheduleId: string, signal?: AbortSignal): Promise<RecordingPolicy> {
  try {
    return await request(`${base(scheduleId)}/recording-policy`, recordingPolicySchema, { envelope: true, cache: "no-store", signal });
  } catch (error) {
    // A route that does not exist (no stable code) is an exam service released before proctoring, which also never
    // asks for recording consent at start. A missing enrollment answers RECORDING_NOT_FOUND and stays a failure.
    if (error instanceof ApiFailure && error.detail.kind === "not_found" && !error.detail.code) return RECORDING_NOT_OFFERED;
    throw error;
  }
}

export function acceptRecordingConsent(scheduleId: string, policyVersion: string, signal?: AbortSignal): Promise<RecordingConsent> {
  return request(`${base(scheduleId)}/recording-consent`, recordingConsentSchema,
    { method: "POST", json: { accepted: true, policyVersion }, envelope: true, cache: "no-store", signal });
}
