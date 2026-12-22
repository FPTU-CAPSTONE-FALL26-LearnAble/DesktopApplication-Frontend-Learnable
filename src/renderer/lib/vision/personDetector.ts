import { FaceDetector, FilesetResolver } from "@mediapipe/tasks-vision";
import { MEDIAPIPE_WASM_URL, PERSON_MODEL_URL } from "./assets";

/**
 * FR-37 §4.4 — MỘT dịch vụ nhận diện người dùng chung cho device check VÀ giám
 * sát trong lúc thi (không dựng hai model). Đếm khuôn mặt = số người trong khung
 * hình: 0 → không có người, 1 → đạt, ≥2 → nhiều người.
 *
 * Giống `lib/gesture/recognizer.ts`: wasm + model là file của chính ứng dụng (./assets.ts).
 */


const MIN_SCORE = 0.5;

export interface FaceBox {
  /** Normalized left edge (0..1 of frame width). */
  x: number;
  /** Normalized top edge (0..1 of frame height). */
  y: number;
  /** Normalized width (0..1 of frame width). */
  width: number;
  /** Normalized height (0..1 of frame height). */
  height: number;
}

export interface PersonDetector {
  /** Số người thấy trong khung hình tại thời điểm `timestampMs`. */
  count(video: HTMLVideoElement, timestampMs: number): number;
  /** Returns normalized bounding boxes for each detected face in the frame. */
  detect?(video: HTMLVideoElement, timestampMs: number): FaceBox[];
  close(): void;
}

export interface PersonDetectorFactory {
  create(): Promise<PersonDetector>;
}

/** Bản thật dùng MediaPipe FaceDetector. Inject factory này vào camera port. */
export const mediapipePersonDetector: PersonDetectorFactory = {
  async create(): Promise<PersonDetector> {
    const fileset = await FilesetResolver.forVisionTasks(MEDIAPIPE_WASM_URL);
    const detector = await FaceDetector.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: PERSON_MODEL_URL, delegate: "GPU" },
      runningMode: "VIDEO",
      minDetectionConfidence: MIN_SCORE,
    });
    return {
      count(video, timestampMs) {
        const result = detector.detectForVideo(video, timestampMs);
        return result.detections.length;
      },
      detect(video, timestampMs) {
        const frameWidth = video.videoWidth;
        const frameHeight = video.videoHeight;
        if (frameWidth <= 0 || frameHeight <= 0) return [];
        const result = detector.detectForVideo(video, timestampMs);
        const boxes: FaceBox[] = [];
        for (const detection of result.detections) {
          const box = detection.boundingBox;
          if (!box) continue;
          boxes.push({
            x: box.originX / frameWidth,
            y: box.originY / frameHeight,
            width: box.width / frameWidth,
            height: box.height / frameHeight,
          });
        }
        return boxes;
      },
      close() {
        detector.close();
      },
    };
  },
};
