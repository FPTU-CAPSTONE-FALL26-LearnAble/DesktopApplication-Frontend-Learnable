import type { MonitoringCameraStatus } from "@shared/domain/monitoring";
import type { RecordingSession, SegmentRegistration } from "@shared/domain/recording";
import { classifyRecordingFailure } from "@/api/recording";
import { CameraCaptureError, type CameraCapture } from "@/lib/media/segmentCapture";
import type { RecorderPorts } from "./ports";
import type { RecordingRecord, SessionRecord } from "./storage";

/** A camera that failed is tried again this often, so a replugged camera resumes recording. */
export const CAMERA_RETRY_MS = 30_000;
/** Waits between attempts at a request that decided nothing, growing up to the last. */
export const RETRY_DELAYS_MS = [5_000, 10_000, 20_000, 30_000];
/** Segments held in memory waiting to upload; beyond this the oldest is dropped and the exam service reports the gap. */
export const MAX_QUEUED_SEGMENTS = 20;
/** About 4 MB a minute: well under the exam service's 10 MB segment limit, enough to see a face and a desk. */
const MAX_BITS_PER_SECOND = 500_000;

export interface RecordingTarget {
  attemptId: string;
  examScheduleId: string;
  candidateId: string;
  /** The camera that passed the device check; null for the system default. */
  cameraDeviceId: string | null;
}

/**
 * `idle`: finding out whether this attempt is recorded. `off`: it is not. `recording`: the camera is being recorded.
 * `camera-problem`: recording is required but the camera cannot be used (tried again every 30 s). `refused`: the exam
 * service takes no recording from this device. `finished`: recording stopped; segments may still be uploading.
 */
export type RecorderPhase = "idle" | "off" | "recording" | "camera-problem" | "refused" | "finished";

export interface ProctoringRecorder {
  phase(): RecorderPhase;
  /** The camera as Live Monitoring should see it. */
  cameraStatus(): MonitoringCameraStatus;
  /** Stops the camera and closes the session; queued segments keep uploading until the upload deadline. Never rejects. */
  finish(): Promise<void>;
  /** Resolves once nothing is left to upload (or nothing more can be). Tests and diagnostics. */
  drained(): Promise<void>;
  /** Stops everything at once, uploads included (the student signed out, say). */
  abort(): void;
}

interface QueuedSegment { recordingId: string; registration: SegmentRegistration; video: Blob }

/**
 * Records the proctoring camera for one attempt on this device and uploads it as the exam service asks: one recording
 * session per launch, 60 s MP4 segments registered, uploaded and verified one at a time, then the session closed with
 * its last number. Nothing here ever holds up answering or reaches the student beyond a spoken notice.
 */
export function openProctoringRecorder(target: RecordingTarget, ports: RecorderPorts): ProctoringRecorder {
  const { attemptId } = target;
  const abort = new AbortController();
  let phase: RecorderPhase = "idle";
  let camera: MonitoringCameraStatus = "Unknown";
  let capture: CameraCapture | null = null;
  let releaseCamera: (() => void) | null = null;
  let finishing = false;
  /** Segments may still arrive (the camera is open or may reopen). The upload loop ends once this is false and empty. */
  let producing = true;
  let uploadStopped = false;
  /** Starting work (policy, session, camera): given up once the exam is over, so it can never hold finish up. */
  const starting = new AbortController();
  let uploadDeadline = Number.POSITIVE_INFINITY;
  const queue: QueuedSegment[] = [];
  let wake: (() => void) | null = null;
  let record: RecordingRecord = { version: 1, candidateId: target.candidateId, attemptId, sessions: [] };
  try { record = ports.storage.read() ?? record; } catch { /* Kept in memory only. */ }

  function save() { try { ports.storage.write(record); } catch { /* Kept in memory only. */ } }
  function updateSession(clientRecordingId: string, change: Partial<SessionRecord>) {
    record = { ...record, sessions: record.sessions.map(s => s.clientRecordingId === clientRecordingId ? { ...s, ...change } : s) };
    save();
  }
  const pastDeadline = () => ports.wallClock() >= uploadDeadline;
  const ended = () => abort.signal.aborted;

  /** Runs `call` until it succeeds or is refused. Returns null when refused, the run was stopped, or time ran out. */
  async function persist<T>(call: (signal: AbortSignal) => Promise<T>, onRefused?: (kind: "drop" | "stop") => void,
    signal: AbortSignal = abort.signal): Promise<T | null> {
    for (let attempt = 0; !signal.aborted; attempt++) {
      try { return await call(signal); } catch (error) {
        if (signal.aborted) return null;
        const kind = classifyRecordingFailure(error);
        if (kind !== "retry") { onRefused?.(kind); return null; }
        if (pastDeadline()) return null;
        await ports.sleep(RETRY_DELAYS_MS[Math.min(attempt, RETRY_DELAYS_MS.length - 1)], signal);
      }
    }
    return null;
  }

  // Uploads -------------------------------------------------------------------------------------------------------

  function enqueue(segment: QueuedSegment) {
    if (uploadStopped) return;
    queue.push(segment);
    while (queue.length > MAX_QUEUED_SEGMENTS) queue.shift();
    wake?.();
  }

  async function uploadOne({ recordingId, registration, video }: QueuedSegment): Promise<void> {
    let stop = false;
    let sha256: string;
    try { sha256 = await ports.sha256(video); } catch { return; }
    const segment = { ...registration, sha256 };
    // Each try registers again (the same metadata renews an expired ticket, and says when the segment is already
    // verified), sends the bytes and asks for verification.
    await persist(async signal => {
      const ticket = await ports.register(recordingId, segment, signal);
      if (ticket.status === "Ready") return;
      await ports.upload(recordingId, segment, ticket, video, signal);
      await ports.verify(recordingId, segment.sequenceNumber, signal);
    }, kind => { if (kind === "stop") stop = true; });
    if (stop) { uploadStopped = true; queue.length = 0; }
  }

  async function uploadLoop(jitterMaxSeconds: () => number): Promise<void> {
    while (!ended()) {
      const next = queue.shift();
      if (!next) {
        if (!producing) return;
        await new Promise<void>(resolve => { wake = resolve; });
        wake = null;
        continue;
      }
      if (uploadStopped || pastDeadline()) { queue.length = 0; continue; }
      // Spread a room's uploads apart, as the exam service asks.
      const jitter = Math.floor(ports.random() * jitterMaxSeconds() * 1000);
      if (jitter > 0 && !finishing) await ports.sleep(jitter, abort.signal);
      await uploadOne(next);
    }
  }

  // Camera ----------------------------------------------------------------------------------------------------------

  async function openCamera(session: RecordingSession, anchor: number, clientRecordingId: string, resumed: boolean): Promise<boolean> {
    const segmentMs = session.segmentDurationSeconds * 1000;
    const bits = Math.min(MAX_BITS_PER_SECOND, Math.floor((session.maxSegmentSizeBytes * 8 * 0.6) / session.segmentDurationSeconds));
    try {
      capture = await ports.openCamera({
        deviceId: target.cameraDeviceId, segmentMs, videoBitsPerSecond: bits, now: ports.now,
        onSegment: ({ video, startedAt, durationMs }) => {
          const entry = record.sessions.find(s => s.clientRecordingId === clientRecordingId);
          const sequenceNumber = (entry?.lastSequence ?? 0) + 1;
          if (sequenceNumber > session.maxSegmentsPerRecording) { void capture?.stop(); return; }
          // Counted and stored before upload, so a crash can never make this session's last number too low.
          updateSession(clientRecordingId, { lastSequence: sequenceNumber });
          if (video.size > session.maxSegmentSizeBytes) return;
          enqueue({ recordingId: session.recordingId, video, registration: {
            sequenceNumber, contentType: "video/mp4", sizeBytes: video.size, sha256: "",
            startedOffsetMs: Math.max(0, Math.floor(startedAt - anchor)), durationMs,
          } });
        },
        onEnded: reason => {
          capture = null;
          releaseCamera?.(); releaseCamera = null;
          if (finishing || ended()) return;
          cameraProblem(reason);
          void retryCamera(session, anchor, clientRecordingId);
        },
      });
    } catch (error) {
      cameraProblem(error instanceof CameraCaptureError ? error.reason : "DeviceUnavailable");
      return false;
    }
    if (finishing || ended()) { const opened = capture; capture = null; await opened?.stop(); return true; }
    try { releaseCamera = ports.holdCamera(); } catch { releaseCamera = null; /* The local audit is best effort. */ }
    phase = "recording";
    camera = "Recording";
    ports.announce(resumed ? "resumed" : "started");
    return true;
  }

  function cameraProblem(reason: "PermissionDenied" | "DeviceUnavailable") {
    const announced = phase === "camera-problem" && camera === reason;
    phase = "camera-problem";
    camera = reason;
    if (!announced) ports.announce(reason === "PermissionDenied" ? "denied" : "unavailable");
  }

  async function retryCamera(session: RecordingSession, anchor: number, clientRecordingId: string): Promise<void> {
    while (!finishing && !ended()) {
      await ports.sleep(CAMERA_RETRY_MS, starting.signal);
      if (finishing || ended()) return;
      if (await openCamera(session, anchor, clientRecordingId, true)) return;
    }
  }

  // Sessions --------------------------------------------------------------------------------------------------------

  /** Closes sessions earlier launches left open, with the last number they handed out. */
  async function closeEarlier(): Promise<void> {
    for (const earlier of record.sessions.filter(s => !s.completed)) {
      if (ended()) return;
      // A session whose start reply never arrived may still exist: the same id returns it, or is refused.
      const recordingId = earlier.recordingId
        ?? (await persist(signal => ports.start(attemptId, earlier.clientRecordingId, signal), undefined, starting.signal))?.recordingId ?? null;
      if (starting.signal.aborted) return;
      if (!recordingId) { updateSession(earlier.clientRecordingId, { completed: true }); continue; }
      const closed = await persist(signal => ports.close(recordingId, earlier.lastSequence, signal), undefined, starting.signal);
      if (starting.signal.aborted) return;
      updateSession(earlier.clientRecordingId, { recordingId, completed: true });
      if (closed) uploadDeadline = Math.min(uploadDeadline, Date.parse(closed.uploadDeadlineAt));
    }
  }

  let current: { clientRecordingId: string; recordingId: string | null } | null = null;
  let jitterSeconds = 0;

  async function run(): Promise<void> {
    const policy = await persist(signal => ports.policy(target.examScheduleId, signal), undefined, starting.signal);
    if (!policy) return;
    if (!policy.recordingRequired) { phase = "off"; return; }
    await closeEarlier();
    if (finishing || ended()) return;

    const clientRecordingId = ports.uuid();
    current = { clientRecordingId, recordingId: null };
    record = { ...record, sessions: [...record.sessions, { clientRecordingId, recordingId: null, lastSequence: 0, completed: false }] };
    save();
    let refusal = false;
    const session = await persist(signal => ports.start(attemptId, clientRecordingId, signal), () => { refusal = true; }, starting.signal);
    if (!session) {
      if (refusal) { phase = "refused"; camera = "Stopped"; updateSession(clientRecordingId, { completed: true }); }
      return;
    }
    // Offsets count from when the reply arrived: never before the exam service's own start, so never outside its window.
    const anchor = ports.now();
    current.recordingId = session.recordingId;
    updateSession(clientRecordingId, { recordingId: session.recordingId });
    uploadDeadline = Date.parse(session.uploadDeadlineAt);
    jitterSeconds = session.uploadJitterMaxSeconds;
    if (finishing || ended()) return;
    if (!(await openCamera(session, anchor, clientRecordingId, false))) void retryCamera(session, anchor, clientRecordingId);
  }

  async function closeCurrent(): Promise<void> {
    if (!current?.recordingId) return;
    const entry = record.sessions.find(s => s.clientRecordingId === current!.clientRecordingId);
    if (!entry || entry.completed) return;
    const recordingId = current.recordingId;
    const closed = await persist(signal => ports.close(recordingId, entry.lastSequence, signal));
    if (closed || !ended()) updateSession(entry.clientRecordingId, { completed: true });
  }

  const running = run().catch(() => { /* Recording never holds up the exam. */ });
  const uploads = uploadLoop(() => jitterSeconds).catch(() => {});
  let finished: Promise<void> | null = null;

  return {
    phase: () => phase,
    cameraStatus: () => camera,
    finish() {
      if (finished) return finished;
      finishing = true;
      starting.abort();
      finished = (async () => {
        const opened = capture;
        capture = null;
        await opened?.stop().catch(() => {});
        releaseCamera?.(); releaseCamera = null;
        await running;
        producing = false;
        if (phase !== "off" && phase !== "refused") { phase = "finished"; camera = "Stopped"; }
        wake?.();
        await closeCurrent();
      })().catch(() => {});
      return finished;
    },
    async drained() { await (finished ?? Promise.resolve()); await uploads; },
    abort() {
      finishing = true;
      producing = false;
      starting.abort();
      abort.abort();
      queue.length = 0;
      const opened = capture;
      capture = null;
      void opened?.stop().catch(() => {});
      releaseCamera?.(); releaseCamera = null;
      wake?.();
      if (phase !== "off" && phase !== "refused") { phase = "finished"; camera = "Stopped"; }
    },
  };
}
