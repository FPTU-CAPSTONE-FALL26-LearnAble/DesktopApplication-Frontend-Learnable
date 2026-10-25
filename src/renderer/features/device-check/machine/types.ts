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

export interface DeviceInfo {
  deviceId: string;
  label: string;
}

/** Lý do lỗi camera (hiện + đọc) — spec §4.6. */
export type CameraErrorReason =
  | "no-camera"
  | "no-image"
  | "no-person"
  | "multiple-persons";

/** Lý do lỗi loa — spec §5. */
export type AudioErrorReason = "no-output" | "none-heard";

/** Kết quả lưu lại để màn thi (SCR-23) dùng đúng thiết bị đã kiểm (spec §3). */
export interface DeviceCheckResult {
  cameraDeviceId: string | null;
  audioOutputDeviceId: string | null;
  gestureAvailable: boolean;
}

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

export interface CameraProbeOk {
  ok: true;
  /** Model bàn tay chạy được không — chỉ ghi nhận, KHÔNG chặn (spec §4.3). */
  gestureAvailable: boolean;
}
export interface CameraProbeFail {
  ok: false;
  reason: CameraErrorReason;
}
export type CameraProbeResult = CameraProbeOk | CameraProbeFail;

/**
 * Cổng thiết bị mà controller phụ thuộc. Bản thật dùng `navigator.mediaDevices`
 * + PersonDetector; bản test là fake đồng bộ, nên mọi kịch bản là tất định.
 */
export interface Ports {
  camera: {
    /** Đã loại camera ảo (spec §4.2). Thứ tự: mặc định OS trước. */
    list(): Promise<DeviceInfo[]>;
    /** Dò một camera: có ảnh + đúng 1 người + model bàn tay. */
    probe(deviceId: string): Promise<CameraProbeResult>;
    /**
     * Mở stream xem trực tiếp cho camera đã đạt (màn `cameraOk`). Tùy chọn: port
     * không có thì UI hiện placeholder. Người gọi PHẢI dừng mọi track khi rời màn.
     */
    openPreview?(deviceId: string): Promise<MediaStream>;
  };
  audio: {
    list(): Promise<DeviceInfo[]>;
    /** Phát âm thử qua loa chỉ định (setSinkId). */
    playTone(deviceId: string): Promise<void>;
    stop(): void;
  };
  announce(message: string, opts?: { assertive?: boolean }): void;
}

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
