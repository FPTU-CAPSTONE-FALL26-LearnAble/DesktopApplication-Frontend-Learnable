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

/** A recording made on the microphone step: a playable clip and whether a voice was picked up. */
export interface VoiceRecording {
  /** A `blob:` URL of the recording, played back on the chosen output. */
  clipUrl: string;
  /** The level rose above silence at some point: someone spoke. */
  voiced: boolean;
}

/** Kết quả lưu lại để màn thi (SCR-23) dùng đúng thiết bị đã kiểm (spec §3). */
export interface DeviceCheckResult {
  cameraDeviceId: string | null;
  audioOutputDeviceId: string | null;
  gestureAvailable: boolean;
  /** The microphone whose recording the student heard back; null when none worked or none was checked. */
  microphoneDeviceId: string | null;
  /**
   * true: the student heard their own recording. false: the microphone did not work and only a test tone confirmed
   * the speakers, so the session is flagged for the lecturer. null: there was no microphone check.
   */
  microphoneOk: boolean | null;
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
  /** From the device check: false flags a microphone that did not work; null or absent when it was not checked. */
  microphoneOk?: boolean | null;
}
