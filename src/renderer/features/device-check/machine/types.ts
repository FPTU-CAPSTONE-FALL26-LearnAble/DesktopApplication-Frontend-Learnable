import type { DeviceInfo, CameraErrorReason, AudioErrorReason, DeviceCheckResult } from "@shared/domain/devices";
export type { DeviceInfo, CameraErrorReason, AudioErrorReason, DeviceCheckResult, CameraProbeResult } from "@shared/domain/devices";
export type { Ports } from "@/types/device-ports";
/**
 * FR-37 · SCR-21 Device Check — kiểu dữ liệu cho máy trạng thái thuần.
 *
 * Máy trạng thái tách khỏi UI (CLAUDE.md "Engineering conventions"): một reducer
 * ĐỒNG BỘ + một controller BẤT ĐỒNG BỘ gọi các "port" thiết bị rồi dispatch sự
 * kiện kết quả. Nhờ tách như vậy, test mô phỏng thiết bị là tất định — không cần
 * camera / loa / model thật.
 */

export type Phase =
  | "intro"
  | "camera"
  | "cameraOk"
  | "cameraError"
  | "audio"
  | "audioError"
  | "done";

export interface Context {
  /** Số lần camera thất bại (mỗi CAMERA_FAILED +1) — hiện trên màn lỗi. */
  cameraAttempts: number;
  /** Số lần kiểm loa lại (mỗi lần audioError rồi CONFIRM +1). */
  audioAttempts: number;
  cameras: DeviceInfo[];
  outputs: DeviceInfo[];
  /** Camera đang chọn trong `cameras`. */
  cameraIndex: number;
  /** Loa đang chọn trong `outputs`. */
  outputIndex: number;
  /** deviceId các loa đã phát mà SV báo "không nghe thấy". */
  outputsTried: string[];
  errorReason: CameraErrorReason | AudioErrorReason | null;
  /**
   * SV chọn "Continue without camera" (Test-Day spec v2, TD-04): nhập bằng bàn
   * phím, phiên bị gắn cờ cho giám khảo xem lại (NFR 4.1, BR-07).
   */
  cameraSkipped: boolean;
  result: DeviceCheckResult;
}

export interface MachineState {
  phase: Phase;
  context: Context;
}

export type Event =
  // Bàn phím (BR-19) — ánh xạ từ keymap dùng chung.
  | { type: "CONFIRM" } // Ctrl+Enter
  | { type: "REPEAT" } // Ctrl+5
  | { type: "HEARD" } // Ctrl+1
  | { type: "NOT_HEARD" } // Ctrl+2
  | { type: "SWITCH_PREV" } // Ctrl+←
  | { type: "SWITCH_NEXT" } // Ctrl+→
  | { type: "SELECT_CAMERA"; index: number } // chọn trực tiếp qua <select>
  | { type: "SELECT_OUTPUT"; index: number } // chọn trực tiếp qua <select>
  // Kết quả từ controller (sau khi đã gọi port thiết bị).
  | { type: "CAMERA_SCANNED"; cameras: DeviceInfo[] }
  | { type: "CAMERA_PASSED"; deviceId: string; gestureAvailable: boolean }
  | { type: "CAMERA_FAILED"; reason: CameraErrorReason }
  | { type: "AUDIO_SCANNED"; outputs: DeviceInfo[] }
  | { type: "AUDIO_NO_DEVICE" }
  | { type: "COUNTDOWN_DONE" }
  | { type: "SKIP_CAMERA" }; // cameraError → audio, không camera

export const initialContext: Context = {
  cameraAttempts: 0,
  audioAttempts: 0,
  cameras: [],
  outputs: [],
  cameraIndex: 0,
  outputIndex: 0,
  outputsTried: [],
  errorReason: null,
  cameraSkipped: false,
  result: {
    cameraDeviceId: null,
    audioOutputDeviceId: null,
    gestureAvailable: false,
  },
};

export const initialState: MachineState = {
  phase: "intro",
  context: initialContext,
};
