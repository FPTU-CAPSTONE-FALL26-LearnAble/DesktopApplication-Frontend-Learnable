import type { CameraProbeResult } from "@shared/domain/devices";
import { FilesetResolver, GestureRecognizer } from "@mediapipe/tasks-vision";
import type { Ports } from "@/types/device-ports";
import {
  mediapipePersonDetector,
  type PersonDetectorFactory,
} from "@/lib/vision/personDetector";
import { createDebugLogger } from "@/lib/debug";
import { excludeVirtualCameras } from "./virtualCameraBlocklist";

const log = createDebugLogger("camera");

/**
 * FR-37 §4 — camera port THẬT (dùng `navigator.mediaDevices`). `list()` xin quyền
 * để có nhãn rồi liệt kê videoinput (đã loại camera ảo); `probe()` mở stream, kiểm
 * có ảnh (không đen / không đóng băng) → đúng 1 người → model bàn tay (chỉ ghi
 * nhận, không chặn — spec §4.3). Trả về kết quả thuần cho máy trạng thái.
 */

const WASM_URL: string =
  import.meta.env.VITE_MEDIAPIPE_WASM_URL ??
  "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21/wasm";
const GESTURE_MODEL_URL: string =
  import.meta.env.VITE_GESTURE_MODEL_URL ??
  "https://storage.googleapis.com/mediapipe-models/gesture_recognizer/gesture_recognizer/float16/1/gesture_recognizer.task";

const SAMPLE_WIDTH = 64;
const SAMPLE_HEIGHT = 48;
const BLACK_LUMA = 8; // dưới ngưỡng này coi như ống kính bị che / không có ảnh
const PERSON_SAMPLES = 5;

const delay = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

async function openStream(deviceId?: string): Promise<MediaStream> {
  return navigator.mediaDevices.getUserMedia({
    video: deviceId ? { deviceId: { exact: deviceId } } : true,
    audio: false,
  });
}

async function attach(stream: MediaStream): Promise<HTMLVideoElement> {
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.srcObject = stream;
  await video.play();
  // Chờ có khung hình thực sự trước khi lấy mẫu.
  if (video.readyState < 2) {
    await new Promise<void>((resolve) => {
      video.onloadeddata = () => resolve();
    });
  }
  return video;
}

function luma(data: Uint8ClampedArray): number {
  let sum = 0;
  for (let i = 0; i < data.length; i += 4)
    sum += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
  return sum / (data.length / 4);
}

function samePixels(a: Uint8ClampedArray, b: Uint8ClampedArray): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 4) if (a[i] !== b[i]) return false;
  return true;
}

/** Có ảnh = stream mở được VÀ khung hình không đen / không đóng băng (spec §4.3). */
async function hasImage(video: HTMLVideoElement): Promise<boolean> {
  const canvas = document.createElement("canvas");
  canvas.width = SAMPLE_WIDTH;
  canvas.height = SAMPLE_HEIGHT;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return true; // không lấy mẫu được thì không chặn
  const sample = (): Uint8ClampedArray => {
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    return ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  };
  const first = sample();
  await delay(200);
  const second = sample();
  const blackish = luma(first) < BLACK_LUMA;
  const frozen = samePixels(first, second);
  return !(blackish || frozen);
}

/** Lấy vài khung để bớt nhiễu một-khung; trả số người lớn nhất quan sát được. */
async function countPersons(
  factory: PersonDetectorFactory,
  video: HTMLVideoElement,
): Promise<number> {
  const detector = await factory.create();
  try {
    let best = 0;
    for (let i = 0; i < PERSON_SAMPLES; i += 1) {
      best = Math.max(best, detector.count(video, performance.now()));
      await delay(60);
    }
    return best;
  } finally {
    detector.close();
  }
}

/** Model bàn tay có tải/chạy được không — chỉ cần nạp model là đủ (spec §4.3). */
async function defaultCheckGesture(): Promise<boolean> {
  try {
    const fileset = await FilesetResolver.forVisionTasks(WASM_URL);
    const recognizer = await GestureRecognizer.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: GESTURE_MODEL_URL, delegate: "GPU" },
      runningMode: "VIDEO",
      numHands: 1,
    });
    recognizer.close();
    return true;
  } catch {
    return false;
  }
}

export function createCameraPort(deps?: {
  detector?: PersonDetectorFactory;
  checkGesture?: () => Promise<boolean>;
}): Ports["camera"] {
  const factory = deps?.detector ?? mediapipePersonDetector;
  const checkGesture = deps?.checkGesture ?? defaultCheckGesture;

  return {
    openPreview(deviceId) {
      log("preview: mở stream", deviceId);
      return openStream(deviceId);
    },

    async list() {
      // Xin quyền một lần để `enumerateDevices` trả về nhãn (spec §4.1).
      try {
        const grant = await openStream();
        grant.getTracks().forEach((track) => track.stop());
      } catch {
        // Quyền từ chối / không có camera — vẫn liệt kê (có thể rỗng).
      }
      const devices = await navigator.mediaDevices.enumerateDevices();
      const cameras = devices
        .filter((device) => device.kind === "videoinput")
        .map((device) => ({
          deviceId: device.deviceId,
          label: device.label || "Camera",
        }));
      const kept = excludeVirtualCameras(cameras);
      log(
        "list:",
        cameras.length,
        "videoinput →",
        kept.length,
        "sau khi loại ảo:",
        kept.map((c) => c.label),
      );
      return kept;
    },

    async probe(deviceId, options): Promise<CameraProbeResult> {
      let stream: MediaStream | null = null;
      let video: HTMLVideoElement | null = null;
      try {
        log("probe: mở stream", deviceId);
        stream = await openStream(deviceId);
        video = await attach(stream);
        const imaged = await hasImage(video);
        log("probe: có ảnh?", imaged);
        if (!imaged) return { ok: false, reason: "no-image" };
        const persons = await countPersons(factory, video);
        log("probe: số người =", persons);
        if (persons === 0) return { ok: false, reason: "no-person" };
        if (persons >= 2) return { ok: false, reason: "multiple-persons" };
        const gestureAvailable = options?.gesture === false ? false : await checkGesture().catch(() => false);
        log("probe: model bàn tay chạy được?", gestureAvailable);
        return { ok: true, gestureAvailable };
      } catch (error) {
        // Mở stream thất bại (thiết bị bận / rút ra) — coi như không có ảnh.
        log("probe: lỗi mở stream →", error);
        return { ok: false, reason: "no-image" };
      } finally {
        stream?.getTracks().forEach((track) => track.stop());
        if (video) video.srcObject = null;
      }
    },
  };
}
