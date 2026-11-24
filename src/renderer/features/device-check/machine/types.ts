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
  /** Get ready: what the speaker test does, and the microphone it uses. */
  | "micPrepare"
  /** Recording the student's voice for a few seconds. */
  | "recording"
  /** Playing the recording back: did the student hear their own voice? */
  | "playback"
  /** The recording was silent: record again, change microphone, or test the speakers with a tone only. */
  | "noVoice"
  /** The test tone on one output. Also the fallback when the microphone does not work. */
  | "audio"
  | "audioError"
  | "done";

/** Silent recordings in a row before the tone-only test starts by itself. */
export const MAX_SILENT_RECORDINGS = 2;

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
  /** The speaker test records the student's voice first (a microphone port exists). */
  micCheck: boolean;
  mics: DeviceInfo[];
  /** Microphone đang chọn trong `mics`. */
  micIndex: number;
  /** Silent recordings so far; at MAX_SILENT_RECORDINGS the tone-only test starts. */
  micAttempts: number;
  /** The microphone did not work (or the student did not hear the recording): the tone checks the speakers alone. */
  micFailed: boolean;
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
  | { type: "SKIP_CAMERA" } // cameraError → audio, không camera
  | { type: "SELECT_MIC"; index: number } // chọn trực tiếp qua <select>
  | { type: "MIC_SCANNED"; mics: DeviceInfo[]; outputs: DeviceInfo[] }
  | { type: "MIC_NONE" } // no microphone: test the speakers with the tone only
  | { type: "RECORDED"; voiced: boolean }
  | { type: "TONE_ONLY" }; // Ctrl+3 on noVoice: skip the microphone, test the speakers with the tone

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
  micCheck: false,
  mics: [],
  micIndex: 0,
  micAttempts: 0,
  micFailed: false,
  result: {
    cameraDeviceId: null,
    audioOutputDeviceId: null,
    gestureAvailable: false,
    microphoneDeviceId: null,
    microphoneOk: null,
  },
};

export const initialState: MachineState = {
  phase: "intro",
  context: initialContext,
};

/** The starting state; `micCheck` when a microphone port exists, so the speaker test records the voice first. */
export function startState(micCheck: boolean): MachineState {
  return micCheck ? { phase: "intro", context: { ...initialContext, micCheck: true } } : initialState;
}
