/**
 * Records the camera as a run of self-contained MP4 segments. The exam service checks each one with ffprobe and accepts
 * only MP4 with one H.264 video stream, no audio, at most 1920 px a side, and a duration within 2 s of what was declared.
 *
 * Each segment is its own MediaRecorder run: the pieces a single recorder hands out with a timeslice are fragments of
 * one file and are not playable on their own. Segments are back to back on one monotonic clock and never overlap.
 */

export interface CapturedSegment {
  video: Blob;
  /** Monotonic ms (the `now` given) when this segment began. */
  startedAt: number;
  durationMs: number;
}

/** Why the camera could not be used: the student or the system refused access, or there is no usable camera. */
export type CameraFailure = "PermissionDenied" | "DeviceUnavailable";

export class CameraCaptureError extends Error {
  constructor(readonly reason: CameraFailure) { super(`camera:${reason}`); }
}

export interface CameraCapture {
  /** Stops recording; the segment in progress is handed out first. Resolves once it has been. */
  stop(): Promise<void>;
}

export interface CaptureOptions {
  deviceId?: string | null;
  segmentMs: number;
  /** Chosen so a full segment stays well under the exam service's size limit. */
  videoBitsPerSecond: number;
  onSegment(segment: CapturedSegment): void;
  /** The camera went away during recording (unplugged, taken by the system). Not called after `stop()`. */
  onEnded(reason: CameraFailure): void;
  now(): number;
}

/** Shorter than this is not worth a segment (the exam service needs a positive duration it can verify). */
const MIN_SEGMENT_MS = 1_000;
const MP4_TYPES = ["video/mp4;codecs=avc1.42E01E", "video/mp4;codecs=avc1", "video/mp4"];

/** The MP4/H.264 recorder type this build supports, or null (then nothing can be recorded that the server accepts). */
export function mp4RecorderType(): string | null {
  if (typeof MediaRecorder === "undefined") return null;
  return MP4_TYPES.find(type => MediaRecorder.isTypeSupported(type)) ?? null;
}

export async function openCameraCapture(options: CaptureOptions): Promise<CameraCapture> {
  const supported = mp4RecorderType();
  if (!supported) throw new CameraCaptureError("DeviceUnavailable");
  const mimeType: string = supported;
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        ...(options.deviceId ? { deviceId: { exact: options.deviceId } } : {}),
        width: { ideal: 640, max: 1280 }, height: { ideal: 480, max: 720 }, frameRate: { ideal: 15, max: 30 },
      },
    });
  } catch (error) {
    const name = (error as { name?: string } | null)?.name;
    throw new CameraCaptureError(name === "NotAllowedError" || name === "SecurityError" ? "PermissionDenied" : "DeviceUnavailable");
  }
  // Only the picture is kept: the exam service refuses a file with an audio stream.
  for (const track of stream.getAudioTracks()) { track.stop(); stream.removeTrack(track); }
  const track = stream.getVideoTracks()[0];
  if (!track) { stopAll(stream); throw new CameraCaptureError("DeviceUnavailable"); }

  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  type Running = { recorder: MediaRecorder; done: Promise<void>; stopAt: number };
  let current: Running | null = null;

  /** Ends the running segment at `at` and hands it out once the recorder has delivered its bytes. */
  function endSegment(at: number): Promise<void> {
    const running = current;
    current = null;
    clearTimeout(timer);
    if (!running) return Promise.resolve();
    running.stopAt = at;
    try { if (running.recorder.state !== "inactive") running.recorder.stop(); } catch { /* Already stopped. */ }
    return running.done;
  }

  function beginSegment(at: number): void {
    if (stopped || track.readyState === "ended") return;
    const chunks: Blob[] = [];
    let recorder: MediaRecorder;
    try { recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: options.videoBitsPerSecond }); }
    catch { failed("DeviceUnavailable"); return; }
    const segment: Running = { recorder, done: Promise.resolve(), stopAt: at };
    segment.done = new Promise<void>(resolve => {
      recorder.ondataavailable = event => { if (event.data.size > 0) chunks.push(event.data); };
      recorder.onstop = () => {
        const durationMs = Math.floor(segment.stopAt - at);
        if (chunks.length > 0 && durationMs >= MIN_SEGMENT_MS) {
          try { options.onSegment({ video: new Blob(chunks, { type: "video/mp4" }), startedAt: at, durationMs }); } catch { /* The owner's problem. */ }
        }
        resolve();
      };
      recorder.onerror = () => { void endSegment(options.now()); };
    });
    try { recorder.start(); } catch { failed("DeviceUnavailable"); return; }
    current = segment;
    timer = setTimeout(rotate, options.segmentMs);
  }

  function rotate(): void {
    if (stopped) return;
    // The next segment starts exactly where this one ends, so the two never overlap.
    const at = options.now();
    void endSegment(at);
    beginSegment(at);
  }

  function failed(reason: CameraFailure): void {
    if (stopped) return;
    stopped = true;
    void endSegment(options.now()).finally(() => stopAll(stream));
    options.onEnded(reason);
  }

  track.addEventListener("ended", () => failed("DeviceUnavailable"));
  beginSegment(options.now());

  return {
    async stop() {
      if (stopped) return;
      stopped = true;
      await endSegment(options.now());
      stopAll(stream);
    },
  };
}

function stopAll(stream: MediaStream): void {
  for (const track of stream.getTracks()) { try { track.stop(); } catch { /* Already stopped. */ } }
}
