import type { GestureSettings } from "./gestures";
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

export interface DeviceResult {
  cameraOk: boolean;
  /** Gesture input is offered: the camera works, the hand model runs and the university enabled gestures. */
  gestureAvailable: boolean;
  /** The gesture settings read at pre-flight, or the built-in ones when they could not be read. */
  gestures: GestureSettings;
  /** The configuration version `gestures` came from; null (or absent) for the built-in settings. */
  gestureVersion?: number | null;
  audioOk: boolean;
  cameraDeviceId: string | null;
  audioOutputDeviceId: string | null;
}
