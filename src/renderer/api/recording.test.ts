import { afterEach, describe, expect, it, vi } from "vitest";
import { acceptRecordingConsent, classifyRecordingFailure, completeRecordingSegment, completeRecordingSession, getRecordingPolicy, registerRecordingSegment,
  startRecordingSession, uploadRecordingSegment } from "./recording";
import { ApiFailure } from "./client";

const SCHEDULE = "00000000-0000-4000-8000-000000000001";
const policy = { enabled: true, recordingRequired: true, cameraUnavailablePolicy: "AllowWithFlag", policyVersion: "recording-policy-v1",
  retentionDays: 30, consentAccepted: false, uploadGraceSeconds: 600, segmentDurationSeconds: 60, uploadJitterMaxSeconds: 10,
  maxSegmentSizeBytes: 52_428_800 };
const envelope = (data: unknown, status = 200) => new Response(JSON.stringify({ success: status < 400, message: "m", data, errors: null }), { status });
const failure = (status: number, errors: string[] | null) => new Response(JSON.stringify({ success: false, message: "no", data: null, errors }), { status });
afterEach(() => { vi.unstubAllGlobals(); });

it("reads the schedule's recording policy", async () => {
  const fetcher = vi.fn(async () => envelope(policy));
  vi.stubGlobal("fetch", fetcher);
  await expect(getRecordingPolicy(SCHEDULE)).resolves.toEqual(policy);
  expect(String((fetcher.mock.calls[0] as unknown[])[0])).toMatch(new RegExp(`/me/exam-schedules/${SCHEDULE}/recording-policy$`));
});

it("treats a missing route as an exam service without proctoring", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 404 })));
  await expect(getRecordingPolicy(SCHEDULE)).resolves.toMatchObject({ enabled: false, recordingRequired: false });
});

it("keeps a missing enrollment a failure", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => failure(404, ["RECORDING_NOT_FOUND"])));
  await expect(getRecordingPolicy(SCHEDULE)).rejects.toMatchObject({ detail: { kind: "not_found", code: "RECORDING_NOT_FOUND" } });
});

it("rejects a required policy without a version", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => envelope({ ...policy, policyVersion: "" })));
  await expect(getRecordingPolicy(SCHEDULE)).rejects.toBeInstanceOf(ApiFailure);
});

it("accepts a policy that applies to no recording without a version", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => envelope({ ...policy, recordingRequired: false, policyVersion: "" })));
  await expect(getRecordingPolicy(SCHEDULE)).resolves.toMatchObject({ recordingRequired: false });
});

it("accepts exactly the given version and nothing else", async () => {
  const fetcher = vi.fn(async (_url: string, _init?: RequestInit) =>
    envelope({ scheduleId: SCHEDULE, recordingConsentAt: "2026-11-23T09:00:00Z", policyVersion: "recording-policy-v1" }));
  vi.stubGlobal("fetch", fetcher);
  await expect(acceptRecordingConsent(SCHEDULE, "recording-policy-v1")).resolves.toMatchObject({ policyVersion: "recording-policy-v1" });
  const [url, init] = fetcher.mock.calls[0]!;
  expect(url).toMatch(/\/recording-consent$/);
  expect(init?.method).toBe("POST");
  expect(JSON.parse(String(init?.body))).toEqual({ accepted: true, policyVersion: "recording-policy-v1" });
});

it("carries the refusal code of a refused acceptance", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => failure(409, ["CONSENT_LOCKED"])));
  await expect(acceptRecordingConsent(SCHEDULE, "recording-policy-v1")).rejects.toMatchObject({ detail: { kind: "conflict", code: "CONSENT_LOCKED" } });
});

describe("recording sessions and segments", () => {
  const ATTEMPT = "00000000-0000-4000-8000-0000000000a1";
  const RECORDING = "00000000-0000-4000-8000-0000000000b1";
  const recording = {
    recordingId: RECORDING, attemptId: ATTEMPT, status: "Recording", revision: "00000000-0000-4000-8000-0000000000c1",
    startedAt: "2026-12-05T09:00:00+00:00", completedAt: null, expiresAt: "2027-01-05T09:00:00+00:00",
    uploadDeadlineAt: "2026-12-05T10:10:00+00:00", lastSequenceNumber: null, segmentDurationSeconds: 60, uploadJitterMaxSeconds: 15,
    maxSegmentSizeBytes: 10_485_760, maxSegmentsPerRecording: 2000, policyVersion: "recording-policy-v1",
    segments: { items: [], pageNumber: 1, pageSize: 20, totalCount: 0, totalPages: 0 }, missingSequenceNumbers: [],
  };
  const segment = { sequenceNumber: 1, contentType: "video/mp4" as const, sizeBytes: 4, sha256: "a".repeat(64), startedOffsetMs: 0, durationMs: 60_000 };
  const call = (fetcher: ReturnType<typeof vi.fn>, n = 0) => fetcher.mock.calls[n] as [string, RequestInit];

  it("starts a session with only the client recording id", async () => {
    const fetcher = vi.fn(async () => envelope(recording, 201));
    vi.stubGlobal("fetch", fetcher);
    await expect(startRecordingSession(ATTEMPT, "00000000-0000-4000-8000-0000000000d1")).resolves.toMatchObject({ recordingId: RECORDING, uploadJitterMaxSeconds: 15 });
    const [url, init] = call(fetcher);
    expect(url).toMatch(new RegExp(`/exam-attempts/${ATTEMPT}/recordings$`));
    expect(init.method).toBe("POST");
    expect(JSON.parse(String(init.body))).toEqual({ clientRecordingId: "00000000-0000-4000-8000-0000000000d1" });
  });

  it("registers a segment and uploads it to the exam service's own storage with the sign-in", async () => {
    const ticket = { recordingId: RECORDING, sequenceNumber: 1, status: "Uploading", uploadUrl: `/api/v1/proctoring-recordings/${RECORDING}/segments/1/content`,
      method: "PUT", requiredHeaders: { "Content-Type": "video/mp4" }, requiresAuthentication: true, expiresAt: "2026-12-05T09:05:00+00:00" };
    const fetcher = vi.fn().mockResolvedValueOnce(envelope(ticket)).mockResolvedValueOnce(new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetcher);
    const issued = await registerRecordingSegment(RECORDING, segment);
    expect(call(fetcher)[0]).toMatch(new RegExp(`/proctoring-recordings/${RECORDING}/segments/upload-url$`));
    expect(JSON.parse(String(call(fetcher)[1].body))).toEqual(segment);
    const video = new Blob([new Uint8Array(4)], { type: "video/mp4" });
    await uploadRecordingSegment(RECORDING, segment, issued, video);
    const [url, init] = call(fetcher, 1);
    expect(url).toMatch(new RegExp(`^https?://[^/]+/api/v1/proctoring-recordings/${RECORDING}/segments/1/content$`));
    expect(init.method).toBe("PUT");
    expect(init.body).toBe(video);
    expect(init.headers).toMatchObject({ "Content-Type": "video/mp4" });
  });

  // jsdom's Blob has no arrayBuffer(); Chromium's does.
  const clip = (data: number[]) => Object.assign(new Blob([new Uint8Array(data)]), { arrayBuffer: async () => new Uint8Array(data).buffer });

  it("hands a presigned upload to main with the segment, never the URL, and fetches nothing itself", async () => {
    const fetcher = vi.fn();
    vi.stubGlobal("fetch", fetcher);
    const desktop = { uploadSegment: vi.fn(async () => ({ ok: true as const })) };
    await uploadRecordingSegment(RECORDING, segment, { sequenceNumber: 1, status: "Uploading", uploadUrl: "https://bucket.s3.example/key?sig=1", method: "PUT",
      requiredHeaders: { "Content-Type": "video/mp4" }, requiresAuthentication: false }, clip([1, 2, 3]), undefined, desktop);
    expect(fetcher).not.toHaveBeenCalled();
    expect(desktop.uploadSegment).toHaveBeenCalledWith({ recordingId: RECORDING, segment, bytes: new Uint8Array([1, 2, 3]) });
  });

  it("turns main's refusal into the same failure the recorder classifies", async () => {
    const desktop = { uploadSegment: vi.fn(async () => ({ ok: false as const, failure: { kind: "validation" as const, status: 400, code: "UPLOAD_CHECKSUM_MISMATCH" } })) };
    const presigned = { sequenceNumber: 1, status: "Uploading", uploadUrl: "https://bucket.s3.example/key", method: "PUT", requiredHeaders: {}, requiresAuthentication: false };
    const error = await uploadRecordingSegment(RECORDING, segment, presigned, clip([1]), undefined, desktop).catch(e => e);
    expect(classifyRecordingFailure(error)).toBe("drop");
    await expect(uploadRecordingSegment(RECORDING, segment, presigned, clip([1]), undefined, undefined)).rejects.toMatchObject({ detail: { kind: "network" } });
  });

  it("verifies a segment and closes the session with its last number", async () => {
    const fetcher = vi.fn()
      .mockResolvedValueOnce(envelope({ sequenceNumber: 1, status: "Ready" }))
      .mockResolvedValueOnce(envelope({ ...recording, status: "Finalizing", lastSequenceNumber: 3 }, 202));
    vi.stubGlobal("fetch", fetcher);
    await completeRecordingSegment(RECORDING, 1);
    expect(call(fetcher)[0]).toMatch(/\/segments\/1\/complete$/);
    await expect(completeRecordingSession(RECORDING, 3)).resolves.toMatchObject({ lastSequenceNumber: 3 });
    expect(JSON.parse(String(call(fetcher, 1)[1].body))).toEqual({ lastSequenceNumber: 3 });
  });

  it("classifies failures: outages retry, a bad video is dropped, a closed window stops", () => {
    expect(classifyRecordingFailure(new ApiFailure({ kind: "network" }))).toBe("retry");
    expect(classifyRecordingFailure(new ApiFailure({ kind: "server", status: 503, code: "MEDIA_VERIFICATION_UNAVAILABLE" }))).toBe("retry");
    expect(classifyRecordingFailure(new ApiFailure({ kind: "conflict", status: 409, code: "UPLOAD_URL_EXPIRED" }))).toBe("retry");
    expect(classifyRecordingFailure(new ApiFailure({ kind: "conflict", status: 409, code: "INVALID_VIDEO" }))).toBe("drop");
    expect(classifyRecordingFailure(new ApiFailure({ kind: "validation", status: 400, code: "INVALID_SEGMENT" }))).toBe("drop");
    expect(classifyRecordingFailure(new ApiFailure({ kind: "conflict", status: 409, code: "UPLOAD_WINDOW_CLOSED" }))).toBe("stop");
    expect(classifyRecordingFailure(new ApiFailure({ kind: "server", status: 410, code: "RECORDING_EXPIRED" }))).toBe("stop");
    expect(classifyRecordingFailure(new ApiFailure({ kind: "conflict", status: 409, code: "RECORDING_CONSENT_REQUIRED" }))).toBe("stop");
  });
});
