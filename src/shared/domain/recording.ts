/**
 * Exam camera recording consent (backend `RecordingConsentController`).
 *
 * When proctoring is on and the exam subject requires a camera, the exam service refuses to start an attempt until the
 * student has accepted the current recording policy version (`RECORDING_CONSENT_REQUIRED`). The desktop asks before
 * admission instead of failing at it, right after the activity record notice.
 */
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
