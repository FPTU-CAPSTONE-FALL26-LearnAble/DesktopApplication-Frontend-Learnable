import { FilesetResolver, GestureRecognizer } from "@mediapipe/tasks-vision";
import type { GestureAction, GestureSettings, RecognizedGesture } from "@shared/domain/gestures";
import { createGestureGate } from "./gate";

/**
 * FR-05 / FR-30 / RULE-02 — nhận diện cử chỉ CLIENT-SIDE bằng MediaPipe
 * (thiết kế §11 mục 1, chờ BA sign-off). Bàn phím luôn là fallback ngang hàng.
 *
 * Mặc định wasm + model tải từ CDN — đủ cho dev. Trước khi đóng gói phòng thi
 * (D5), bundle hai asset này vào installer và trỏ env vào file cục bộ.
 */

const WASM_URL: string =
  import.meta.env.VITE_MEDIAPIPE_WASM_URL ??
  "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21/wasm";
const MODEL_URL: string =
  import.meta.env.VITE_GESTURE_MODEL_URL ??
  "https://storage.googleapis.com/mediapipe-models/gesture_recognizer/gesture_recognizer/float16/1/gesture_recognizer.task";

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

export async function startGestureRecognition(opts: {
  video: HTMLVideoElement;
  /** Camera cụ thể (đã đạt ở device check); bỏ trống = mặc định của OS. */
  deviceId?: string;
  /** Threshold, hold, cooldown, release and bindings: the university's, or the built-in ones. */
  settings: GestureSettings;
  onAction: (action: GestureAction, gesture: string) => void;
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

  const fileset = await FilesetResolver.forVisionTasks(WASM_URL);
  const recognizer = await GestureRecognizer.createFromOptions(fileset, {
    baseOptions: { modelAssetPath: MODEL_URL, delegate: "GPU" },
    runningMode: "VIDEO",
    numHands: 1,
  });

  let stopped = false;
  const gate = createGestureGate(opts.settings);

  const loop = (): void => {
    if (stopped) return;
    if (opts.video.readyState >= 2) {
      const now = performance.now();
      const top = recognizer.recognizeForVideo(opts.video, now).gestures[0]?.[0];
      const gesture = !top ? null : Object.hasOwn(GESTURE_CODES, top.categoryName) ? GESTURE_CODES[top.categoryName] : top.categoryName;
      const action = gate(gesture, top?.score ?? 0, now);
      if (action && gesture) opts.onAction(action, gesture);
    }
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);

  return {
    stop() {
      stopped = true;
      recognizer.close();
      for (const track of stream.getTracks()) track.stop();
      opts.video.srcObject = null;
    },
  };
}
