import { describe, expect, it, vi } from "vitest";
import { BackendError } from "../preflight/backend-client";
import { createSegmentUploader, type SegmentUploadPorts } from "./segment-upload";

const RECORDING = "00000000-0000-4000-8000-0000000000aa";
const segment = { sequenceNumber: 2, contentType: "video/mp4" as const, sizeBytes: 3, sha256: "a".repeat(64), startedOffsetMs: 60_000, durationMs: 60_000 };
const bytes = new Uint8Array([1, 2, 3]);
const presigned = { sequenceNumber: 2, status: "Uploading", uploadUrl: "https://bucket.s3.ap-southeast-2.amazonaws.com/proctoring/x.mp4?X-Amz-Signature=s",
  method: "PUT", requiredHeaders: { "Content-Type": "video/mp4", "Content-Length": "3", "x-amz-checksum-sha256": "c" }, requiresAuthentication: false };

function setup(ticket: unknown = presigned, storage: Response | Error = new Response(null, { status: 200 })) {
  const call = vi.fn(async () => ticket);
  const storageFetch = vi.fn(async () => { if (storage instanceof Error) throw storage; return storage; });
  const ports: SegmentUploadPorts = { backend: { token: async () => "tok", call }, storageFetch: storageFetch as unknown as typeof fetch };
  return { call, storageFetch, upload: createSegmentUploader(ports) };
}

describe("segment upload from main", () => {
  it("registers the segment itself and PUTs the bytes to the address the exam service gave, without credentials", async () => {
    const t = setup();
    await expect(t.upload({ recordingId: RECORDING, segment, bytes })).resolves.toEqual({ ok: true });
    expect(t.call).toHaveBeenCalledWith("POST", `/proctoring-recordings/${RECORDING}/segments/upload-url`, "tok", expect.any(Number), undefined, segment);
    const [url, init] = t.storageFetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(presigned.uploadUrl);
    // Electron's main fetch refuses a request that sets Content-Length itself; it sends the body's length instead.
    expect(init).toMatchObject({ method: "PUT", body: bytes, redirect: "error", credentials: "omit" });
    expect(init.headers).toEqual({ "Content-Type": "video/mp4", "x-amz-checksum-sha256": "c" });
  });

  it("sends nothing for a segment the exam service already verified", async () => {
    const t = setup({ ...presigned, status: "Ready", uploadUrl: null });
    await expect(t.upload({ recordingId: RECORDING, segment, bytes })).resolves.toEqual({ ok: true });
    expect(t.storageFetch).not.toHaveBeenCalled();
  });

  it("refuses an address that is not HTTPS or that carries credentials, and the exam service's own storage", async () => {
    for (const ticket of [{ ...presigned, uploadUrl: "http://bucket.example/x" }, { ...presigned, uploadUrl: "https://u:p@bucket.example/x" },
      { ...presigned, uploadUrl: "/api/v1/proctoring-recordings/x/segments/2/content", requiresAuthentication: true }]) {
      const t = setup(ticket);
      await expect(t.upload({ recordingId: RECORDING, segment, bytes })).resolves.toMatchObject({ ok: false });
      expect(t.storageFetch).not.toHaveBeenCalled();
    }
  });

  it("refuses bytes that do not match the declared size before contacting anyone", async () => {
    const t = setup();
    await expect(t.upload({ recordingId: RECORDING, segment, bytes: new Uint8Array(5) })).resolves.toEqual({ ok: false, failure: { kind: "validation", code: "UPLOAD_SIZE_MISMATCH" } });
    expect(t.call).not.toHaveBeenCalled();
  });

  it("carries the exam service's refusal and storage failures as API failure kinds", async () => {
    const refused = setup();
    refused.call.mockRejectedValueOnce(new BackendError("http", 409, "RECORDING_WINDOW_CLOSED"));
    await expect(refused.upload({ recordingId: RECORDING, segment, bytes })).resolves.toEqual({ ok: false, failure: { kind: "conflict", status: 409, code: "RECORDING_WINDOW_CLOSED" } });
    const outage = setup();
    outage.call.mockRejectedValueOnce(new BackendError("ambiguous"));
    await expect(outage.upload({ recordingId: RECORDING, segment, bytes })).resolves.toEqual({ ok: false, failure: { kind: "network" } });
    await expect(setup(presigned, new Response(null, { status: 403 })).upload({ recordingId: RECORDING, segment, bytes }))
      .resolves.toEqual({ ok: false, failure: { kind: "forbidden", status: 403 } });
    await expect(setup(presigned, new TypeError("offline")).upload({ recordingId: RECORDING, segment, bytes }))
      .resolves.toEqual({ ok: false, failure: { kind: "network" } });
  });

  it("is signed out without a stored sign-in", async () => {
    const t = setup();
    const upload = createSegmentUploader({ backend: { token: async () => null, call: t.call }, storageFetch: t.storageFetch as unknown as typeof fetch });
    await expect(upload({ recordingId: RECORDING, segment, bytes })).resolves.toEqual({ ok: false, failure: { kind: "unauthorized" } });
  });
});
