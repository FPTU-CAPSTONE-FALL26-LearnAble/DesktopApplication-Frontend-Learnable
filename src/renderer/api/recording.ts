/**
 * Camera recording consent (backend RecordingConsentController): read the policy for a schedule, then accept it.
 * The exam service refuses to start a camera-recorded attempt without this consent.
 */
import { z } from "zod";
import { ApiFailure, request } from "./client";
import { recordingConsentSchema, recordingPolicySchema, recordingSessionSchema, segmentStatusSchema, segmentUploadTicketSchema }
  from "@shared/contracts/recording";
import type { RecordingUploadApi, SegmentUploadResult } from "@shared/contracts/recording-upload";
import type { RecordingConsent, RecordingPolicy, RecordingSession, SegmentRegistration, SegmentUploadTicket } from "@shared/domain/recording";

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

const recordingBase = (recordingId: string) => `/proctoring-recordings/${encodeURIComponent(recordingId)}`;

/**
 * Opens a camera recording session for the attempt. Idempotent per `clientRecordingId`: the same id returns the session
 * already made, so a request that may have reached the exam service is simply sent again.
 */
export function startRecordingSession(attemptId: string, clientRecordingId: string, signal?: AbortSignal): Promise<RecordingSession> {
  return request(`/exam-attempts/${encodeURIComponent(attemptId)}/recordings`, recordingSessionSchema,
    { method: "POST", json: { clientRecordingId }, envelope: true, cache: "no-store", signal });
}

/** Registers one finished segment and gets where to upload it. The same metadata again renews the ticket. */
export function registerRecordingSegment(recordingId: string, segment: SegmentRegistration, signal?: AbortSignal): Promise<SegmentUploadTicket> {
  return request(`${recordingBase(recordingId)}/segments/upload-url`, segmentUploadTicketSchema,
    { method: "POST", json: segment, envelope: true, cache: "no-store", signal });
}

/**
 * Sends a segment's bytes as the ticket says: to the exam service's own storage with the sign-in, or to presigned
 * storage. The exam window may not reach a storage host while restricted, so main sends presigned uploads: it
 * registers the segment again itself and uses only the address the exam service gives it.
 */
export async function uploadRecordingSegment(recordingId: string, segment: SegmentRegistration, ticket: SegmentUploadTicket, video: Blob,
  signal?: AbortSignal, desktop: RecordingUploadApi | undefined = window.learnable?.recording): Promise<void> {
  if (!ticket.uploadUrl) return;
  if (ticket.requiresAuthentication) {
    const init = { method: ticket.method, headers: ticket.requiredHeaders, body: video, cache: "no-store" as const, signal };
    // The exam service names its own route from its root (`/api/v1/...`), so it is sent to the API's origin.
    const target = new URL(ticket.uploadUrl, apiOrigin());
    await request(`${target.pathname}${target.search}`, z.undefined(), { ...init, baseUrl: target.origin });
    return;
  }
  if (!desktop) throw new ApiFailure({ kind: "network" });
  const bytes = new Uint8Array(await video.arrayBuffer());
  if (signal?.aborted) throw new ApiFailure({ kind: "network" });
  let result: SegmentUploadResult;
  try { result = await desktop.uploadSegment({ recordingId, segment, bytes }); } catch { throw new ApiFailure({ kind: "network" }); }
  if (!result.ok) throw new ApiFailure(result.failure);
}

/** Asks the exam service to verify an uploaded segment (size, checksum, MP4/H.264, duration). */
export function completeRecordingSegment(recordingId: string, sequenceNumber: number, signal?: AbortSignal): Promise<unknown> {
  return request(`${recordingBase(recordingId)}/segments/${sequenceNumber}/complete`, segmentStatusSchema,
    { method: "POST", envelope: true, cache: "no-store", signal });
}

/** Declares the session's last segment number. Missing segments below it may still be uploaded until the deadline. */
export function completeRecordingSession(recordingId: string, lastSequenceNumber: number, signal?: AbortSignal): Promise<RecordingSession> {
  return request(`${recordingBase(recordingId)}/complete`, recordingSessionSchema,
    { method: "POST", json: { lastSequenceNumber }, envelope: true, cache: "no-store", signal });
}

function apiOrigin(): string {
  const base: string = import.meta.env.VITE_API_BASE_URL ?? "/api/v1";
  return new URL(base, window.location.href).origin;
}

/**
 * What to do after a recording request failed.
 * `retry`: nothing was decided (outage, server fault, rate limit, unreadable reply, upload ticket expired); try again.
 * `drop`: this segment itself was refused (bad video, mismatch); sending it again cannot help, the next one may.
 * `stop`: the exam service takes no more recording for this session (window closed, consent, limits, not found).
 */
export type RecordingFailure = "retry" | "drop" | "stop";
const DROP = new Set(["INVALID_SEGMENT", "INVALID_VIDEO", "INVALID_VIDEO_DURATION", "UPLOAD_METADATA_MISMATCH", "SEGMENT_SEQUENCE_REUSED",
  "SEGMENT_TIME_OVERLAP", "INVALID_CAPTURE_WINDOW", "UPLOAD_CHECKSUM_MISMATCH", "UPLOAD_SIZE_MISMATCH"]);
const RETRY = new Set(["UPLOAD_URL_EXPIRED", "UPLOAD_NOT_FOUND", "MEDIA_VERIFICATION_UNAVAILABLE", "VIDEO_VERIFICATION_TIMEOUT"]);
export function classifyRecordingFailure(error: unknown): RecordingFailure {
  if (!(error instanceof ApiFailure)) return "retry";
  const { kind, status, code } = error.detail;
  if (code && RETRY.has(code)) return "retry";
  if (code && DROP.has(code)) return "drop";
  if (kind === "network" || kind === "parse" || kind === "storage") return "retry";
  if (kind === "server" && (status === undefined || status >= 500 || status === 429)) return "retry";
  if (kind === "validation") return "drop";
  return "stop";
}
