import type { RecordingPolicy, RecordingSession, SegmentRegistration, SegmentUploadTicket } from "@shared/domain/recording";
import {
  completeRecordingSegment, completeRecordingSession, getRecordingPolicy, registerRecordingSegment, startRecordingSession,
  uploadRecordingSegment,
} from "@/api/recording";
import { openCameraCapture, type CameraCapture, type CaptureOptions } from "@/lib/media/segmentCapture";
import { holdCamera } from "@/lib/media/cameraUse";
import { createRecordingStorage, type RecordingStorage } from "./storage";

/** The exam service, the camera and the device, as the recorder uses them; a test hands in fakes. */
export interface RecorderPorts {
  policy(scheduleId: string, signal?: AbortSignal): Promise<RecordingPolicy>;
  start(attemptId: string, clientRecordingId: string, signal?: AbortSignal): Promise<RecordingSession>;
  register(recordingId: string, segment: SegmentRegistration, signal?: AbortSignal): Promise<SegmentUploadTicket>;
  upload(recordingId: string, segment: SegmentRegistration, ticket: SegmentUploadTicket, video: Blob, signal?: AbortSignal): Promise<void>;
  verify(recordingId: string, sequenceNumber: number, signal?: AbortSignal): Promise<unknown>;
  close(recordingId: string, lastSequenceNumber: number, signal?: AbortSignal): Promise<RecordingSession>;
  openCamera(options: CaptureOptions): Promise<CameraCapture>;
  sha256(video: Blob): Promise<string>;
  storage: RecordingStorage;
  /** Marks the camera in use for main's local camera audit; returns the release. */
  holdCamera(): () => void;
  announce(message: "started" | "resumed" | "unavailable" | "denied"): void;
  /** Monotonic ms. */
  now(): number;
  /** Wall-clock ms, to compare with the exam service's upload deadline. */
  wallClock(): number;
  random(): number;
  uuid(): string;
  sleep(ms: number, signal: AbortSignal): Promise<void>;
}

async function sha256Hex(video: Blob): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", await video.arrayBuffer());
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
}

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise(resolve => {
    if (signal.aborted) return resolve();
    const timer = setTimeout(done, ms);
    function done() { clearTimeout(timer); signal.removeEventListener("abort", done); resolve(); }
    signal.addEventListener("abort", done);
  });
}

export function realRecorderPorts(candidateId: string, attemptId: string, announce: RecorderPorts["announce"]): RecorderPorts {
  return {
    policy: getRecordingPolicy, start: startRecordingSession, register: registerRecordingSegment, upload: (recordingId, segment, ticket, video, signal) => uploadRecordingSegment(recordingId, segment, ticket, video, signal),
    verify: completeRecordingSegment, close: completeRecordingSession, openCamera: openCameraCapture, sha256: sha256Hex,
    storage: createRecordingStorage(candidateId, attemptId), holdCamera, announce,
    now: () => performance.now(), wallClock: () => Date.now(), random: Math.random, uuid: () => crypto.randomUUID(), sleep,
  };
}

