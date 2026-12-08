/**
 * Exam camera recording consent (backend `RecordingConsentController`).
 *
 * When proctoring is on and the exam subject requires a camera, the exam service refuses to start an attempt until the
 * student has accepted the current recording policy version (`RECORDING_CONSENT_REQUIRED`). The desktop asks before
 * admission instead of failing at it, right after the activity record notice.
 */
import type { CameraRule } from "./devices";

export type CameraUnavailablePolicy = "Block" | "AllowWithFlag" | "Allow";

export interface RecordingPolicy {
  /** Proctoring is switched on for the server (or the existing attempt records). */
  enabled: boolean;
  /** This schedule's attempt will be recorded: proctoring on and the exam subject requires a camera. */
  recordingRequired: boolean;
  cameraUnavailablePolicy: CameraUnavailablePolicy;
  /** The exact version the consent must name; accepting another version is refused. */
  policyVersion: string;
  retentionDays: number;
  /** True only when consent for this exact version is already on file. */
  consentAccepted: boolean;
  uploadGraceSeconds: number;
  segmentDurationSeconds: number;
  uploadJitterMaxSeconds: number;
  maxSegmentSizeBytes: number;
}

export interface RecordingConsent {
  scheduleId: string;
  recordingConsentAt: string;
  policyVersion: string;
}

/** Nothing to accept: this attempt is not recorded, or this version was already accepted. */
export const recordingConsentSatisfied = (policy: RecordingPolicy) => !policy.recordingRequired || policy.consentAccepted;

/** What the device check asks of the camera: the camera-unavailable policy applies only when the camera is recorded. */
export function cameraRuleOf(policy: RecordingPolicy): CameraRule {
  return policy.recordingRequired ? CAMERA_RULES[policy.cameraUnavailablePolicy] : "optional";
}
const CAMERA_RULES: Record<CameraUnavailablePolicy, CameraRule> = { Block: "required", AllowWithFlag: "flag", Allow: "optional" };

/**
 * One camera recording session of an attempt (backend `AttemptProctoringRecordingsController`). The desktop opens one per
 * app launch; the exam service keeps each 60 s MP4 segment apart and reports which numbers it never verified.
 */
export interface RecordingSession {
  recordingId: string;
  attemptId: string;
  /** Recording, Finalizing, Ready, Incomplete or Deleted. */
  status: string;
  startedAt: string;
  completedAt: string | null;
  /** After this the exam service refuses segments: the attempt's end plus the upload grace. */
  uploadDeadlineAt: string;
  lastSequenceNumber: number | null;
  segmentDurationSeconds: number;
  uploadJitterMaxSeconds: number;
  maxSegmentSizeBytes: number;
  maxSegmentsPerRecording: number;
  missingSequenceNumbers: number[];
}

/** What a segment's upload needs: where to PUT the bytes, or nothing when the segment is already verified. */
export interface SegmentUploadTicket {
  sequenceNumber: number;
  /** `Ready`: already verified, nothing to send. */
  status: string;
  uploadUrl: string | null;
  method: string;
  requiredHeaders: Record<string, string>;
  /** True for the exam service's own storage (send the sign-in); false for a presigned storage URL. */
  requiresAuthentication: boolean;
}

/** One finished camera segment, described as the exam service registers it. */
export interface SegmentRegistration {
  sequenceNumber: number;
  contentType: "video/mp4";
  sizeBytes: number;
  sha256: string;
  startedOffsetMs: number;
  durationMs: number;
}
