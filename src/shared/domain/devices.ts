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

export interface DeviceCheckReport {
  cameraOk: boolean;
  gestureAvailable: boolean;
  audioOk: boolean;
}
export interface DeviceResult extends DeviceCheckReport {
  cameraDeviceId: string | null;
  audioOutputDeviceId: string | null;
}
