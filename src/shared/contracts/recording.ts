import { z } from "zod";
import type { RecordingConsent, RecordingPolicy, RecordingSession, SegmentUploadTicket } from "../domain/recording";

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

const instant = z.string().datetime({ offset: true });

/** POST/GET /exam-attempts/{attemptId}/recordings and the /proctoring-recordings/{id}/complete reply. */
export const recordingSessionSchema = z.object({
  recordingId: z.string().uuid(),
  attemptId: z.string().uuid(),
  status: z.string(),
  startedAt: instant,
  completedAt: instant.nullable(),
  uploadDeadlineAt: instant,
  lastSequenceNumber: z.number().int().nullable(),
  segmentDurationSeconds: z.number().int().positive(),
  uploadJitterMaxSeconds: z.number().int().nonnegative(),
  maxSegmentSizeBytes: z.number().int().positive(),
  maxSegmentsPerRecording: z.number().int().positive(),
  missingSequenceNumbers: z.array(z.number().int()),
}).passthrough().transform(({ recordingId, attemptId, status, startedAt, completedAt, uploadDeadlineAt, lastSequenceNumber,
  segmentDurationSeconds, uploadJitterMaxSeconds, maxSegmentSizeBytes, maxSegmentsPerRecording, missingSequenceNumbers }): RecordingSession => ({
  recordingId, attemptId, status, startedAt, completedAt, uploadDeadlineAt, lastSequenceNumber,
  segmentDurationSeconds, uploadJitterMaxSeconds, maxSegmentSizeBytes, maxSegmentsPerRecording, missingSequenceNumbers,
}));

/** POST /proctoring-recordings/{recordingId}/segments/upload-url. */
export const segmentUploadTicketSchema = z.object({
  sequenceNumber: z.number().int().positive(),
  status: z.string(),
  uploadUrl: z.string().min(1).nullable(),
  method: z.string().min(1),
  requiredHeaders: z.record(z.string()),
  requiresAuthentication: z.boolean(),
}).passthrough().transform(({ sequenceNumber, status, uploadUrl, method, requiredHeaders, requiresAuthentication }): SegmentUploadTicket =>
  ({ sequenceNumber, status, uploadUrl, method, requiredHeaders, requiresAuthentication }));

/** POST /proctoring-recordings/{recordingId}/segments/{n}/complete. */
export const segmentStatusSchema = z.object({ sequenceNumber: z.number().int().positive(), status: z.string() }).passthrough();
