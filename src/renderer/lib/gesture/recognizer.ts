import { FilesetResolver, GestureRecognizer } from "@mediapipe/tasks-vision";
import type { GestureAction, GestureSettings, RecognizedGesture } from "@shared/domain/gestures";
import { createGestureGate } from "./gate";
import { createSubmitHold, type SubmitHoldEvent } from "./submitHold";
import { createHandPresenceTracker, createOcclusionSampler } from "./handPresence";
import { GESTURE_MODEL_URL, MEDIAPIPE_WASM_URL } from "../vision/assets";

/**
 * FR-05 / FR-30 / RULE-02 — nhận diện cử chỉ CLIENT-SIDE bằng MediaPipe
 * (thiết kế §11 mục 1, chờ BA sign-off). Bàn phím luôn là fallback ngang hàng.
 *
 * Wasm và model là file của chính ứng dụng (lib/vision/assets.ts): cửa sổ thi chặn mọi host khác.
 */


export type { GestureAction } from "@shared/domain/gestures";

/**
 * MediaPipe's category names for the gestures the exam service knows by code. MediaPipe's Victory is the two-finger
 * sign, and its Pointing_Up is one extended index finger held upright.
 */
export const GESTURE_CODES: Readonly<Record<string, RecognizedGesture>> = {
  Open_Palm: "OPEN_PALM",
  Closed_Fist: "CLOSED_FIST",
  Thumb_Up: "THUMB_UP",
  Thumb_Down: "THUMB_DOWN",
  Victory: "TWO_FINGERS",
  Pointing_Up: "ONE_FINGER",
};

export interface GestureController {
  stop(): void;
}

/** One recognised camera frame, for the development preview. Never logged or sent anywhere. */
export interface GestureFrame {
  /** MediaPipe's top category ("None" when it sees a hand but no known pose), or null with no hand. */
  category: string | null;
  /** The exam service's code for it, or null when there is none. */
  gesture: string | null;
  score: number;
  /** "Left" or "Right" as MediaPipe reports it, or null with no hand. */
  hand: string | null;
  /** How long recognising this frame took, in milliseconds. */
  inferenceMs: number;
  at: number;
}

export async function startGestureRecognition(opts: {
  video: HTMLVideoElement;
  /** Camera cụ thể (đã đạt ở device check); bỏ trống = mặc định của OS. */
  deviceId?: string;
  /** Threshold, hold, cooldown, release and bindings: the university's, or the built-in ones. */
  settings: GestureSettings;
  onAction: (action: GestureAction, gesture: string) => void;
  /** BR-19: the closed fist held to submit began, ended early, or lasted the full five seconds. */
  onSubmitHold?: (event: SubmitHoldEvent) => void;
  /** Called once when the camera is covered/ended or no hand is detected for the fallback timeout (MSG15). */
  onHandLost?: () => void;
  noHandTimeoutMs?: number;
  occludedTimeoutMs?: number;
  /** Development preview only: called with every recognised frame. */
  onFrame?: (frame: GestureFrame) => void;
}): Promise<GestureController> {
  const stream = await navigator.mediaDevices.getUserMedia({
    video: {
      width: 640,
      height: 480,
      ...(opts.deviceId ? { deviceId: { exact: opts.deviceId } } : {}),
    },
    audio: false,
  });
  opts.video.srcObject = stream;
  await opts.video.play();

  const fileset = await FilesetResolver.forVisionTasks(MEDIAPIPE_WASM_URL);
  const recognizer = await GestureRecognizer.createFromOptions(fileset, {
    baseOptions: { modelAssetPath: GESTURE_MODEL_URL, delegate: "GPU" },
    runningMode: "VIDEO",
    numHands: 1,
  });

  let stopped = false;
  let handLostNotified = false;
  const gate = createGestureGate(opts.settings);
  const submitHold = createSubmitHold({ minScore: opts.settings.minScore });
  const trackPresence = opts.onHandLost
    ? createHandPresenceTracker({ noHandTimeoutMs: opts.noHandTimeoutMs, occludedTimeoutMs: opts.occludedTimeoutMs })
    : null;
  const sampleOccluded = opts.onHandLost ? createOcclusionSampler() : null;
  let lastOcclusionCheck = -Infinity;
  let lastOccluded = false;

  const notifyHandLost = () => {
    if (stopped || handLostNotified) return;
    handLostNotified = true;
    opts.onHandLost?.();
  };
  const videoTracks = stream.getVideoTracks();
  for (const track of videoTracks) track.addEventListener("ended", notifyHandLost);

  const loop = (): void => {
    if (stopped) return;
    if (opts.video.readyState >= 2) {
      const now = performance.now();
      const result = recognizer.recognizeForVideo(opts.video, now);
      const top = result.gestures[0]?.[0];
      const handVisible = Boolean(result.landmarks?.length || top);
      const gesture = !top ? null : Object.hasOwn(GESTURE_CODES, top.categoryName) ? GESTURE_CODES[top.categoryName] : top.categoryName;
      opts.onFrame?.({
        category: top?.categoryName ?? null,
        gesture: top && Object.hasOwn(GESTURE_CODES, top.categoryName) ? GESTURE_CODES[top.categoryName] : null,
        score: top?.score ?? 0,
        hand: result.handedness[0]?.[0]?.categoryName ?? null,
        inferenceMs: performance.now() - now,
        at: now,
      });
      if (trackPresence && sampleOccluded) {
        if (now - lastOcclusionCheck >= 250) {
          lastOcclusionCheck = now;
          lastOccluded = sampleOccluded(opts.video);
        }
        if (trackPresence({ handVisible, occluded: lastOccluded, now })) {
          notifyHandLost();
          return;
        }
      }
      const action = gate(gesture, top?.score ?? 0, now);
      if (action && gesture) opts.onAction(action, gesture);
      const held = submitHold(gesture, top?.score ?? 0, now);
      if (held) opts.onSubmitHold?.(held);
    }
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);

  return {
    stop() {
      stopped = true;
      for (const track of videoTracks) track.removeEventListener("ended", notifyHandLost);
      recognizer.close();
      for (const track of stream.getTracks()) track.stop();
      opts.video.srcObject = null;
    },
  };
}
