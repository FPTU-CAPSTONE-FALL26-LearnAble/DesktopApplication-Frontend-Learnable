import { z } from "zod";
import type { ActivityBatchResult, ActivityConsent, ActivityPolicy, ActivitySession } from "../domain/activity";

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

const isoDateTime = z.string().datetime({ offset: true });

/** POST /exam-attempts/{attemptId}/activity-sessions (Student only). Repeating a clientSessionId returns the same session. */
export const activitySessionSchema = z.object({
  sessionId: z.string().uuid(),
  attemptId: z.string().uuid(),
  clientSessionId: z.string().uuid(),
  schemaVersion: z.number().int(),
  serverTime: isoDateTime,
  clientStartedAt: isoDateTime,
  timelineAnchorAt: isoDateTime.nullable(),
  timeBasis: z.string().nullable(),
  expiresAt: isoDateTime,
  uploadDeadlineAt: isoDateTime,
}) satisfies z.ZodType<ActivitySession, z.ZodTypeDef, unknown>;

/** POST /exam-attempts/{attemptId}/activities/batch (Student only). */
export const activityBatchResultSchema = z.object({
  acceptedEventIds: z.array(z.string().uuid()).nullable().transform(ids => ids ?? []),
  duplicateEventIds: z.array(z.string().uuid()).nullable().transform(ids => ids ?? []),
  serverTime: isoDateTime,
}) satisfies z.ZodType<ActivityBatchResult, z.ZodTypeDef, unknown>;

/** The backend's per-request limits (validators): 1..100 events, 2048 metadata bytes, schema version 1. */
export const ACTIVITY_SCHEMA_VERSION = 1;
export const ACTIVITY_MAX_BATCH = 100;
export const ACTIVITY_MAX_METADATA_BYTES = 2048;
export const ACTIVITY_MAX_ELAPSED_MS = 604_800_000;
