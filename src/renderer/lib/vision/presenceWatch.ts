import { createDebugLogger } from "@/lib/debug";
import { mediapipePersonDetector, type PersonDetectorFactory } from "./personDetector";

const log = createDebugLogger("presence");

/**
 * Counts the people in the camera frame about once a second during the exam (FR-37 §4.4: the same face model as the
 * device check). It reads its own off-screen copy of the camera the device check passed, so it runs whether or not
 * gestures or recording are on. Frames never leave this function: only the count is passed on.
 *
 * While the camera itself is gone (unplugged, permission withdrawn) nothing is counted: that is the recording's
 * "camera unavailable" notice, not the student leaving the frame.
 */
export interface PresenceWatch {
  stop(): void;
}

export interface PresenceWatchOptions {
  deviceId: string;
  /** Called with each count and the time it was taken (ms since the epoch). */
  onSample: (persons: number, now: number) => void;
  intervalMs?: number;
  detector?: PersonDetectorFactory;
  getStream?: (deviceId: string) => Promise<MediaStream>;
}

const openStream = (deviceId: string) => navigator.mediaDevices.getUserMedia({
  // The same size the gesture camera asks for, so the device is shared rather than reopened at another resolution.
  video: { width: 640, height: 480, deviceId: { exact: deviceId } },
  audio: false,
});

export async function startPresenceWatch({
  deviceId, onSample, intervalMs = 1_000, detector = mediapipePersonDetector, getStream = openStream,
}: PresenceWatchOptions): Promise<PresenceWatch> {
  const stream = await getStream(deviceId);
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.srcObject = stream;
  const release = () => {
    stream.getTracks().forEach(track => track.stop());
    video.srcObject = null;
  };
  let model: Awaited<ReturnType<PersonDetectorFactory["create"]>>;
  try {
    await video.play();
    model = await detector.create();
  } catch (error) {
    release();
    throw error;
  }
  log("watching", deviceId);

  const cameraLive = () => stream.getVideoTracks().some(track => track.readyState === "live" && !track.muted);
  const timer = window.setInterval(() => {
    if (video.readyState < 2 || !cameraLive()) return;
    try {
      onSample(model.count(video, performance.now()), Date.now());
    } catch (error) {
      log("count failed", error);
    }
  }, intervalMs);

  return {
    stop() {
      window.clearInterval(timer);
      model.close();
      release();
      log("stopped");
    },
  };
}
