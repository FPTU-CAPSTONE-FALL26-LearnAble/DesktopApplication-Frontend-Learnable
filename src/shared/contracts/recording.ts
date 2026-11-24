import { z } from "zod";
import type { RecordingConsent, RecordingPolicy } from "../domain/recording";

/** GET /me/exam-schedules/{scheduleId}/recording-policy (Student only). */
export const recordingPolicySchema = z.object({
  enabled: z.boolean(),
  recordingRequired: z.boolean(),
  cameraUnavailablePolicy: z.enum(["Block", "AllowWithFlag", "Allow"]),
  policyVersion: z.string().max(100),
  retentionDays: z.number().int().nonnegative(),
  consentAccepted: z.boolean(),
  uploadGraceSeconds: z.number().int().nonnegative(),
  segmentDurationSeconds: z.number().int().nonnegative(),
  uploadJitterMaxSeconds: z.number().int().nonnegative(),
  maxSegmentSizeBytes: z.number().int().nonnegative(),
}).refine(policy => !policy.recordingRequired || policy.policyVersion.length > 0, "A required recording policy names its version") satisfies z.ZodType<RecordingPolicy, z.ZodTypeDef, unknown>;

/** POST /me/exam-schedules/{scheduleId}/recording-consent. Repeating the same version returns the original consent. */
export const recordingConsentSchema = z.object({
  scheduleId: z.string().uuid(),
  recordingConsentAt: z.string().datetime({ offset: true }),
  policyVersion: z.string().min(1).max(100),
}) satisfies z.ZodType<RecordingConsent, z.ZodTypeDef, unknown>;
