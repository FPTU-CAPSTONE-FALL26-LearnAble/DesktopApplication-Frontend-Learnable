import { describe, expect, it, vi } from "vitest";
import { ApiFailure } from "@/api/client";
import { CameraCaptureError, type CaptureOptions } from "@/lib/media/segmentCapture";
import type { RecordingPolicy, RecordingSession, SegmentRegistration } from "@shared/domain/recording";
import { openProctoringRecorder, MAX_QUEUED_SEGMENTS } from "./recorder";
import type { RecorderPorts } from "./ports";
import type { RecordingRecord } from "./storage";

const ATTEMPT = "6f1c1c6e-1111-4c1c-9c1c-1c1c1c1c1c1c";
const RECORDING = "7a2b2b7e-2222-4b2b-8b2b-2b2b2b2b2b2b";
const target = { attemptId: ATTEMPT, examScheduleId: "schedule", candidateId: "candidate", cameraDeviceId: "cam-1" };
const policy = (required = true): RecordingPolicy => ({
  enabled: true, recordingRequired: required, cameraUnavailablePolicy: "AllowWithFlag", policyVersion: "recording-policy-v1",
  retentionDays: 30, consentAccepted: true, uploadGraceSeconds: 600, segmentDurationSeconds: 60, uploadJitterMaxSeconds: 0,
  maxSegmentSizeBytes: 10 * 1024 * 1024,
});
const session = (over: Partial<RecordingSession> = {}): RecordingSession => ({
  recordingId: RECORDING, attemptId: ATTEMPT, status: "Recording", startedAt: "2026-12-05T09:00:00Z", completedAt: null,
  uploadDeadlineAt: "2999-01-01T00:00:00Z", lastSequenceNumber: null, segmentDurationSeconds: 60, uploadJitterMaxSeconds: 0,
  maxSegmentSizeBytes: 10 * 1024 * 1024, maxSegmentsPerRecording: 2000, missingSequenceNumbers: [], ...over,
});
const failure = (kind: "network" | "conflict" | "server", code?: string, status?: number) =>
  new ApiFailure({ kind, ...(code ? { code } : {}), ...(status ? { status } : {}) } as ConstructorParameters<typeof ApiFailure>[0]);
const flush = async () => { for (let i = 0; i < 400; i++) await Promise.resolve(); };

function setup(over: Partial<RecorderPorts> = {}, stored: RecordingRecord | null = null) {
  let clock = 1_000;
  let captureOptions: CaptureOptions | null = null;
  const stop = vi.fn(async () => {});
  let record = stored;
  let ids = 0;
  const ports: RecorderPorts = {
    policy: vi.fn(async () => policy()),
    start: vi.fn(async () => session()),
    register: vi.fn(async (_id: string, segment: SegmentRegistration) => ({
      sequenceNumber: segment.sequenceNumber, status: "Uploading", uploadUrl: "/api/v1/upload", method: "PUT",
      requiredHeaders: { "Content-Type": "video/mp4" }, requiresAuthentication: true,
    })),
    upload: vi.fn(async () => {}),
    verify: vi.fn(async () => ({})),
    close: vi.fn(async () => session({ status: "Finalizing" })),
    openCamera: vi.fn(async (options: CaptureOptions) => { captureOptions = options; return { stop }; }),
    sha256: vi.fn(async () => "a".repeat(64)),
    storage: { read: () => record, write: next => { record = next; } },
    holdCamera: vi.fn(() => vi.fn()),
    announce: vi.fn(),
    now: () => clock,
    wallClock: () => Date.parse("2026-12-05T09:30:00Z"),
    random: () => 0,
    uuid: () => `00000000-0000-4000-8000-00000000000${++ids}`,
    sleep: vi.fn(async () => {}),
    ...over,
  };
  return {
    ports,
    recorder: openProctoringRecorder(target, ports),
    stop,
    record: () => record,
    tick: (ms: number) => { clock += ms; },
    emit(durationMs = 60_000, size = 1000) {
      const startedAt = clock;
      clock += durationMs;
      captureOptions!.onSegment({ video: new Blob([new Uint8Array(size)], { type: "video/mp4" }), startedAt, durationMs });
    },
    end: (reason: "DeviceUnavailable" | "PermissionDenied") => captureOptions!.onEnded(reason),
    options: () => captureOptions,
  };
}

describe("proctoring recorder", () => {
  it("does nothing when the attempt is not recorded", async () => {
    const t = setup({ policy: vi.fn(async () => policy(false)) });
    await flush();
    expect(t.recorder.phase()).toBe("off");
    expect(t.ports.start).not.toHaveBeenCalled();
    expect(t.ports.openCamera).not.toHaveBeenCalled();
    expect(t.recorder.cameraStatus()).toBe("Unknown");
  });

  it("opens a session, records the chosen camera and uploads each segment: register, upload, verify", async () => {
    const t = setup();
    await flush();
    expect(t.ports.start).toHaveBeenCalledWith(ATTEMPT, "00000000-0000-4000-8000-000000000001", expect.anything());
    expect(t.options()).toMatchObject({ deviceId: "cam-1", segmentMs: 60_000 });
    expect(t.options()!.videoBitsPerSecond).toBeLessThanOrEqual(500_000);
    expect(t.recorder.phase()).toBe("recording");
    expect(t.recorder.cameraStatus()).toBe("Recording");
    expect(t.ports.holdCamera).toHaveBeenCalledTimes(1);
    expect(t.ports.announce).toHaveBeenCalledWith("started");

    t.tick(250);
    t.emit(60_000, 1234);
    t.emit(60_000, 2000);
    await flush();
    expect(t.ports.register).toHaveBeenNthCalledWith(1, RECORDING, {
      sequenceNumber: 1, contentType: "video/mp4", sizeBytes: 1234, sha256: "a".repeat(64), startedOffsetMs: 250, durationMs: 60_000,
    }, expect.anything());
    expect(t.ports.register).toHaveBeenNthCalledWith(2, RECORDING, expect.objectContaining({ sequenceNumber: 2, startedOffsetMs: 60_250 }),
      expect.anything());
    expect(t.ports.upload).toHaveBeenCalledTimes(2);
    expect(t.ports.verify).toHaveBeenNthCalledWith(1, RECORDING, 1, expect.anything());
    expect(t.ports.verify).toHaveBeenNthCalledWith(2, RECORDING, 2, expect.anything());
    expect(t.record()!.sessions).toEqual([
      { clientRecordingId: "00000000-0000-4000-8000-000000000001", recordingId: RECORDING, lastSequence: 2, completed: false },
    ]);
  });

  it("on finish stops the camera, uploads the last segment and closes the session with its last number", async () => {
    const t = setup();
    await flush();
    t.emit();
    (t.stop as ReturnType<typeof vi.fn>).mockImplementation(async () => { t.emit(12_000); });
    await t.recorder.finish();
    await t.recorder.drained();
    expect(t.ports.verify).toHaveBeenCalledTimes(2);
    expect(t.ports.close).toHaveBeenCalledWith(RECORDING, 2, expect.anything());
    expect(t.recorder.phase()).toBe("finished");
    expect(t.recorder.cameraStatus()).toBe("Stopped");
    expect(t.record()!.sessions[0]).toMatchObject({ lastSequence: 2, completed: true });
  });

  it("keeps recording when the local camera audit fails", async () => {
    const t = setup({ holdCamera: vi.fn(() => { throw new Error("no bridge"); }) });
    await flush();
    expect(t.recorder.phase()).toBe("recording");
    expect(t.recorder.cameraStatus()).toBe("Recording");
  });

  it("skips a segment the exam service already verified", async () => {
    const t = setup({ register: vi.fn(async () => ({ sequenceNumber: 1, status: "Ready", uploadUrl: null, method: "PUT", requiredHeaders: {}, requiresAuthentication: false })) });
    await flush();
    t.emit();
    await flush();
    expect(t.ports.upload).not.toHaveBeenCalled();
    expect(t.ports.verify).not.toHaveBeenCalled();
  });

  it("retries a segment through an outage, then moves on after a refused video", async () => {
    const upload = vi.fn()
      .mockRejectedValueOnce(failure("network"))
      .mockResolvedValue(undefined);
    const verify = vi.fn()
      .mockResolvedValueOnce({})
      .mockRejectedValueOnce(failure("conflict", "INVALID_VIDEO"))
      .mockResolvedValue({});
    const t = setup({ upload, verify });
    await flush();
    t.emit(); t.emit(); t.emit();
    await flush();
    expect(upload).toHaveBeenCalledTimes(4); // 1 twice, then 2 and 3
    expect(verify.mock.calls.map(call => call[1])).toEqual([1, 2, 3]);
    expect(t.ports.sleep).toHaveBeenCalledWith(5_000, expect.anything());
  });

  it("stops uploading when the exam service closes the window", async () => {
    const register = vi.fn().mockRejectedValue(failure("conflict", "UPLOAD_WINDOW_CLOSED", 409));
    const t = setup({ register });
    await flush();
    t.emit(); t.emit();
    await flush();
    expect(register).toHaveBeenCalledTimes(1);
  });

  it("drops the oldest segments beyond the in-memory limit", async () => {
    let release!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    const upload = vi.fn(async () => { await gate; });
    const t = setup({ upload });
    await flush();
    t.emit();
    await flush(); // #1 is uploading; the next ones wait in memory
    for (let i = 0; i < MAX_QUEUED_SEGMENTS + 5; i++) t.emit();
    release();
    await flush();
    const sent = (t.ports.register as ReturnType<typeof vi.fn>).mock.calls.map(call => (call[1] as SegmentRegistration).sequenceNumber);
    expect(sent[0]).toBe(1);
    expect(sent[1]).toBe(7); // #2..#6 dropped
    expect(sent).toHaveLength(MAX_QUEUED_SEGMENTS + 1);
    expect(sent.at(-1)).toBe(MAX_QUEUED_SEGMENTS + 6);
  });

  it("reports a blocked camera, keeps trying, and resumes the same session", async () => {
    const openCamera = vi.fn()
      .mockRejectedValueOnce(new CameraCaptureError("PermissionDenied"))
      .mockImplementation(async () => ({ stop: async () => {} }));
    let wakeCamera!: () => void;
    const sleep = vi.fn((ms: number) => ms === 30_000 ? new Promise<void>(resolve => { wakeCamera = resolve; }) : Promise.resolve());
    const t = setup({ openCamera, sleep });
    await flush();
    expect(t.recorder.phase()).toBe("camera-problem");
    expect(t.recorder.cameraStatus()).toBe("PermissionDenied");
    expect(t.ports.announce).toHaveBeenCalledWith("denied");
    wakeCamera();
    await flush();
    expect(t.recorder.cameraStatus()).toBe("Recording");
    expect(t.ports.announce).toHaveBeenLastCalledWith("resumed");
    expect(t.ports.start).toHaveBeenCalledTimes(1);
  });

  it("reports an unplugged camera as unavailable", async () => {
    const sleep = vi.fn(() => new Promise<void>(() => {}));
    const t = setup({ sleep });
    await flush();
    t.end("DeviceUnavailable");
    expect(t.recorder.cameraStatus()).toBe("DeviceUnavailable");
    expect(t.ports.announce).toHaveBeenLastCalledWith("unavailable");
  });

  it("closes a session an earlier launch left open before opening a new one", async () => {
    const stored: RecordingRecord = { version: 1, candidateId: "candidate", attemptId: ATTEMPT, sessions: [
      { clientRecordingId: "11111111-1111-4111-8111-111111111111", recordingId: "22222222-2222-4222-8222-222222222222", lastSequence: 7, completed: false },
    ] };
    const t = setup({}, stored);
    await flush();
    expect(t.ports.close).toHaveBeenCalledWith("22222222-2222-4222-8222-222222222222", 7, expect.anything());
    expect(t.ports.start).toHaveBeenCalledTimes(1);
    expect(t.record()!.sessions.map(s => s.completed)).toEqual([true, false]);
  });

  it("never records when the exam service refuses the session", async () => {
    const t = setup({ start: vi.fn().mockRejectedValue(failure("conflict", "RECORDING_CONSENT_REQUIRED", 409)) });
    await flush();
    expect(t.recorder.phase()).toBe("refused");
    expect(t.ports.openCamera).not.toHaveBeenCalled();
  });

  it("finishing before a session exists gives up starting instead of hanging", async () => {
    const t = setup({ policy: vi.fn().mockRejectedValue(failure("network")), sleep: vi.fn((_ms: number, signal: AbortSignal) =>
      new Promise<void>(resolve => signal.addEventListener("abort", () => resolve()))) });
    await flush();
    await t.recorder.finish();
    expect(t.ports.start).not.toHaveBeenCalled();
    expect(t.ports.openCamera).not.toHaveBeenCalled();
  });
});
