import { FaceDetector, FilesetResolver } from "@mediapipe/tasks-vision";

/**
 * FR-37 §4.4 — MỘT dịch vụ nhận diện người dùng chung cho device check VÀ giám
 * sát trong lúc thi (không dựng hai model). Đếm khuôn mặt = số người trong khung
 * hình: 0 → không có người, 1 → đạt, ≥2 → nhiều người.
 *
 * Giống `lib/gesture/recognizer.ts`: wasm + model tải từ CDN cho dev; trước khi
 * đóng gói phòng thi (D5) bundle asset vào installer và trỏ env vào file cục bộ.
 */

const WASM_URL: string =
  import.meta.env.VITE_MEDIAPIPE_WASM_URL ??
  "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21/wasm";
const MODEL_URL: string =
  import.meta.env.VITE_PERSON_MODEL_URL ??
  "https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite";

const MIN_SCORE = 0.5;

export interface PersonDetector {
  /** Số người thấy trong khung hình tại thời điểm `timestampMs`. */
  count(video: HTMLVideoElement, timestampMs: number): number;
  close(): void;
}

export interface PersonDetectorFactory {
  create(): Promise<PersonDetector>;
}

/** Bản thật dùng MediaPipe FaceDetector. Inject factory này vào camera port. */
export const mediapipePersonDetector: PersonDetectorFactory = {
  async create(): Promise<PersonDetector> {
    const fileset = await FilesetResolver.forVisionTasks(WASM_URL);
    const detector = await FaceDetector.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: MODEL_URL, delegate: "GPU" },
      runningMode: "VIDEO",
      minDetectionConfidence: MIN_SCORE,
    });
    return {
      count(video, timestampMs) {
        const result = detector.detectForVideo(video, timestampMs);
        return result.detections.length;
      },
      close() {
        detector.close();
      },
    };
  },
};
