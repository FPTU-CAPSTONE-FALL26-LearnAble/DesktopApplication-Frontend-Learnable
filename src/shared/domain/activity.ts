/**
 * Exam activity logging consent (backend `ActivityConsentController`).
 *
 * When the exam service has activity logging switched on, it refuses to start an attempt until the student has accepted
 * the current policy version (`ACTIVITY_CONSENT_REQUIRED`). The desktop asks before admission instead of failing at it.
 */
export interface ActivityPolicy {
  /** Whether activity is logged for this schedule's attempt. When false nothing needs accepting. */
  enabled: boolean;
  /** The exact version the consent must name; accepting another version is refused. */
  policyVersion: string;
  retentionDays: number;
  /** True only when consent for this exact version is already on file. */
  consentAccepted: boolean;
  uploadGraceSeconds: number;
  maxBatchSize: number;
  maxMetadataBytes: number;
  flushIntervalSeconds: number;
  flushJitterSeconds: number;
  eventTypes: string[];
}

export interface ActivityConsent {
  scheduleId: string;
  consentAt: string;
  policyVersion: string;
}

/** Nothing to accept: logging is off, or this version was already accepted. */
export const activityConsentSatisfied = (policy: ActivityPolicy) => !policy.enabled || policy.consentAccepted;
