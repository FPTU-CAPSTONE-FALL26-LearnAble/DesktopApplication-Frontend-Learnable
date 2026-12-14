import { z } from "zod";

/**
 * One camera segment for main to send to presigned storage. The exam window may not reach the storage host while
 * restricted, and it never names where the bytes go: main registers the segment with the exam service itself and sends
 * the bytes only to the address that answer gives.
 */
export const segmentUploadRequestSchema = z.object({
  recordingId: z.string().uuid(),
  segment: z.object({
    sequenceNumber: z.number().int().positive(),
    contentType: z.literal("video/mp4"),
    sizeBytes: z.number().int().positive(),
    sha256: z.string().regex(/^[0-9a-f]{64}$/),
    startedOffsetMs: z.number().int().nonnegative(),
    durationMs: z.number().int().positive(),
  }).strict(),
  bytes: z.instanceof(Uint8Array),
}).strict();
export type SegmentUploadRequest = z.infer<typeof segmentUploadRequestSchema>;

/**
 * `failure` mirrors the renderer's API failure kinds, so the recorder decides to retry, drop or stop as for any other
 * recording call. `code` is the exam service's stable refusal code, when it gave one.
 */
export type SegmentUploadFailure = (
  | { kind: "server"; status: number }
  | { kind: "network" | "unauthorized" | "not_found" | "conflict" | "forbidden" | "validation" }
) & { status?: number; code?: string };
export type SegmentUploadResult = { ok: true } | { ok: false; failure: SegmentUploadFailure };

export interface RecordingUploadApi {
  uploadSegment(request: SegmentUploadRequest): Promise<SegmentUploadResult>;
}

export const RECORDING_UPLOAD_IPC = { upload: "recording:upload-segment" } as const;
