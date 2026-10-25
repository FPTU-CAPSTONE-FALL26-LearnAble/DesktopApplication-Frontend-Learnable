import { FilesetResolver, GestureRecognizer } from "@mediapipe/tasks-vision";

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

export type GestureAction = "next" | "prev" | "confirm";

/** Cử chỉ MediaPipe → hành động thi. Giữ bảng này nhỏ và dễ học thuộc. */
const GESTURE_ACTIONS: Record<string, GestureAction> = {
  Open_Palm: "next", // xòe bàn tay → câu tiếp
  Closed_Fist: "prev", // nắm tay → câu trước
  Thumb_Up: "confirm", // giơ ngón cái → chọn phương án kế tiếp của câu hiện tại
};

const MIN_SCORE = 0.7;
const MIN_INTERVAL_MS = 1200; // chống lặp khi giữ nguyên cử chỉ

export interface GestureController {
  stop(): void;
}

export async function startGestureRecognition(opts: {
  video: HTMLVideoElement;
  /** Camera cụ thể (đã đạt ở device check); bỏ trống = mặc định của OS. */
  deviceId?: string;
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
  let lastFiredAt = 0;
  let lastGesture = "";

  const loop = (): void => {
    if (stopped) return;
    if (opts.video.readyState >= 2) {
      const result = recognizer.recognizeForVideo(opts.video, performance.now());
      const top = result.gestures[0]?.[0];
      if (top && top.score >= MIN_SCORE) {
        const action = GESTURE_ACTIONS[top.categoryName];
        const now = performance.now();
        const isNew = top.categoryName !== lastGesture;
        if (action && (isNew || now - lastFiredAt >= MIN_INTERVAL_MS)) {
          lastFiredAt = now;
          lastGesture = top.categoryName;
          opts.onAction(action, top.categoryName);
        }
      } else {
        lastGesture = "";
      }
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
