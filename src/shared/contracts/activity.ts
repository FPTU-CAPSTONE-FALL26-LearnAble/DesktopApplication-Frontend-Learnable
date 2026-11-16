import { z } from "zod";
import type { ActivityConsent, ActivityPolicy } from "../domain/activity";

/** GET /me/exam-schedules/{scheduleId}/activity-policy (Student only). */
export const activityPolicySchema = z.object({
  enabled: z.boolean(),
  policyVersion: z.string().max(100),
  retentionDays: z.number().int().nonnegative(),
  consentAccepted: z.boolean(),
  uploadGraceSeconds: z.number().int().nonnegative(),
  maxBatchSize: z.number().int().nonnegative(),
  maxMetadataBytes: z.number().int().nonnegative(),
  flushIntervalSeconds: z.number().int().nonnegative(),
  flushJitterSeconds: z.number().int().nonnegative(),
  eventTypes: z.array(z.string()),
}).refine(policy => !policy.enabled || policy.policyVersion.length > 0, "An enabled policy names its version") satisfies z.ZodType<ActivityPolicy, z.ZodTypeDef, unknown>;

/** POST /me/exam-schedules/{scheduleId}/activity-consent. Repeating the same version returns the original consent. */
export const activityConsentSchema = z.object({
  scheduleId: z.string().uuid(),
  consentAt: z.string().datetime({ offset: true }),
  policyVersion: z.string().min(1).max(100),
}) satisfies z.ZodType<ActivityConsent, z.ZodTypeDef, unknown>;
