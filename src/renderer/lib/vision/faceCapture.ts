import { holdCamera } from "@/lib/media/cameraUse";
import { createCameraPort } from "@/lib/media/cameraProbe";
import {
  evaluateFraming,
  type FramingStatus,
} from "./framing";
import {
  mediapipePersonDetector,
  type PersonDetector,
  type PersonDetectorFactory,
} from "./personDetector";

export const CAPTURE_WIDTH = 640;
export const CAPTURE_HEIGHT = 480;
export const FRAMING_INTERVAL_MS = 200;
export const GOOD_HOLD_MS = 1_000;
export const FRAME_COUNT = 5;
export const FRAME_INTERVAL_MS = 200;
export const FRAMING_TIMEOUT_MS = 20_000;
export const JPEG_QUALITY = 0.85;

const SAMPLE_WIDTH = 64;
const SAMPLE_HEIGHT = 48;
const BLACK_LUMA = 8;

export interface FaceCameraOption {
  deviceId: string;
  label: string;
}

export type FaceCaptureResult =
  /** The camera is still on, so the preview keeps moving; call `release` when the server has answered. */
  | { kind: "captured"; frames: Blob[]; release: () => void }
  | { kind: "cancelled" }
  | { kind: "timeout" }
  | { kind: "camera-error" };

export interface FaceCaptureOptions {
  deviceId?: string;
  signal: AbortSignal;
  /** Optional preview video element (decorative, aria-hidden). */
  previewVideo?: HTMLVideoElement | null;
  onStatus?: (phase: "opening" | "framing") => void;
  onFraming?: (status: FramingStatus, nowMs: number) => void;
  detector?: PersonDetectorFactory;
  getStream?: (deviceId?: string) => Promise<MediaStream>;
  now?: () => number;
}

/** Lists available non-virtual cameras using the existing camera port. */
export async function listFaceCameras(): Promise<FaceCameraOption[]> {
  return createCameraPort().list();
}

function defaultOpenStream(deviceId?: string): Promise<MediaStream> {
  return navigator.mediaDevices.getUserMedia({
    video: {
      width: { ideal: CAPTURE_WIDTH },
      height: { ideal: CAPTURE_HEIGHT },
      ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
    },
    audio: false,
  });
}

function frameLuma(
  video: HTMLVideoElement,
  canvas: HTMLCanvasElement,
  ctx: CanvasRenderingContext2D,
): number {
  ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
  const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  let sum = 0;
  for (let i = 0; i < data.length; i += 4) {
    sum += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
  }
  return sum / (data.length / 4);
}

function captureJpeg(
  video: HTMLVideoElement,
  canvas: HTMLCanvasElement,
  ctx: CanvasRenderingContext2D,
): Promise<Blob | null> {
  ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), "image/jpeg", JPEG_QUALITY);
  });
}

function wait(ms: number, signal: AbortSignal): Promise<boolean> {
  if (signal.aborted) return Promise.resolve(false);
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve(true);
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      resolve(false);
    };
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

/**
 * Opens the selected camera at 640×480, guides the student until framing is good
 * for 1 second, and captures 5 JPEG frames 200 ms apart in memory. After a capture
 * the camera stays on until `release` or an abort; every other result has released it.
 */
export async function captureFaceFrames(
  options: FaceCaptureOptions,
): Promise<FaceCaptureResult> {
  const {
    deviceId,
    signal,
    previewVideo,
    onStatus,
    onFraming,
    detector: detectorFactory = mediapipePersonDetector,
    getStream = defaultOpenStream,
    now = () => performance.now(),
  } = options;

  if (signal.aborted) return { kind: "cancelled" };

  onStatus?.("opening");

  let stream: MediaStream | null = null;
  let video: HTMLVideoElement | null = null;
  let detector: PersonDetector | null = null;
  let releaseHold: (() => void) | null = null;

  let released = false;

  const cleanup = () => {
    // Once only: a late release must not blank the preview of a newer capture.
    if (released) return;
    released = true;
    try {
      detector?.close();
    } catch { /* ignore */ }
    detector = null;

    if (stream) {
      stream.getTracks().forEach((track) => track.stop());
      stream = null;
    }
    if (video) {
      video.srcObject = null;
      video = null;
    }
    if (previewVideo) {
      previewVideo.srcObject = null;
    }
    releaseHold?.();
    releaseHold = null;
  };

  try {
    stream = await getStream(deviceId);
    if (signal.aborted) {
      cleanup();
      return { kind: "cancelled" };
    }
    releaseHold = holdCamera();

    video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    video.srcObject = stream;
    if (previewVideo) {
      previewVideo.srcObject = stream;
      void previewVideo.play().catch(() => {});
    }
    await video.play();
    if (video.readyState < 2) {
      await new Promise<void>((resolve, reject) => {
        const onLoaded = () => {
          signal.removeEventListener("abort", onAbort);
          resolve();
        };
        const onAbort = () => {
          video?.removeEventListener("loadeddata", onLoaded);
          reject(new DOMException("Aborted", "AbortError"));
        };
        video!.addEventListener("loadeddata", onLoaded, { once: true });
        signal.addEventListener("abort", onAbort, { once: true });
      });
    }

    detector = await detectorFactory.create();
    if (signal.aborted) {
      cleanup();
      return { kind: "cancelled" };
    }

    const sampleCanvas = document.createElement("canvas");
    sampleCanvas.width = SAMPLE_WIDTH;
    sampleCanvas.height = SAMPLE_HEIGHT;
    const sampleCtx = sampleCanvas.getContext("2d", { willReadFrequently: true });

    const captureCanvas = document.createElement("canvas");
    captureCanvas.width = CAPTURE_WIDTH;
    captureCanvas.height = CAPTURE_HEIGHT;
    const captureCtx = captureCanvas.getContext("2d");

    if (!captureCtx) {
      cleanup();
      return { kind: "camera-error" };
    }

    onStatus?.("framing");

    const startedAt = now();
    let goodSince: number | null = null;

    while (!signal.aborted) {
      const trackLive = stream
        .getVideoTracks()
        .some((track) => track.readyState === "live" && !track.muted);
      if (!trackLive) {
        cleanup();
        return { kind: "camera-error" };
      }

      const timestamp = now();
      if (timestamp - startedAt >= FRAMING_TIMEOUT_MS) {
        cleanup();
        return { kind: "timeout" };
      }

      const hasImage = sampleCtx
        ? frameLuma(video, sampleCanvas, sampleCtx) >= BLACK_LUMA
        : true;
      const faces = hasImage
        ? detector.detect
          ? detector.detect(video, timestamp)
          : []
        : [];
      const status = evaluateFraming({ hasImage, faces });
      onFraming?.(status, timestamp);

      if (status === "good") {
        if (goodSince === null) goodSince = timestamp;
        if (timestamp - goodSince >= GOOD_HOLD_MS) {
          const frames: Blob[] = [];
          for (let i = 0; i < FRAME_COUNT; i += 1) {
            if (signal.aborted) {
              cleanup();
              return { kind: "cancelled" };
            }
            const blob = await captureJpeg(video, captureCanvas, captureCtx);
            if (!blob) {
              cleanup();
              return { kind: "camera-error" };
            }
            frames.push(blob);
            if (i < FRAME_COUNT - 1) {
              const ok = await wait(FRAME_INTERVAL_MS, signal);
              if (!ok) {
                cleanup();
                return { kind: "cancelled" };
              }
            }
          }
          if (signal.aborted) {
            cleanup();
            return { kind: "cancelled" };
          }
          signal.addEventListener("abort", cleanup, { once: true });
          const release = () => {
            signal.removeEventListener("abort", cleanup);
            cleanup();
          };
          return { kind: "captured", frames, release };
        }
      } else {
        goodSince = null;
      }

      const ok = await wait(FRAMING_INTERVAL_MS, signal);
      if (!ok) {
        cleanup();
        return { kind: "cancelled" };
      }
    }

    cleanup();
    return { kind: "cancelled" };
  } catch {
    cleanup();
    return signal.aborted ? { kind: "cancelled" } : { kind: "camera-error" };
  }
}
