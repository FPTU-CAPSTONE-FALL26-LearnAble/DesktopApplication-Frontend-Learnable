import type { DeviceInfo, CameraErrorReason, CameraRule } from "@shared/domain/devices";
export type { DeviceInfo, CameraErrorReason, CameraRule, DeviceCheckResult, CameraProbeResult } from "@shared/domain/devices";
export type { Ports } from "@/types/device-ports";

/**
 * FR-37 · SCR-21 Device check on one screen. The camera, microphone and speakers each keep their own status, all
 * shown at once. The checks run in one order so the spoken guidance never talks over itself: the camera, then the
 * student says their name into the microphone, then the test sound plays and the student answers once.
 *
 * The reducer is pure and synchronous; the hook calls the device ports and dispatches what they report, so tests
 * with fake devices are deterministic.
 */

/** checking → ok, or failed (try another camera, try again, or continue without one when the exam allows it). */
export type CameraStatus = "checking" | "ok" | "failed" | "skipped";

/**
 * waiting: the camera check comes first. listening: say your name. ok: a voice was picked up. quiet: no voice yet;
 * the speaker test goes ahead and the microphone keeps listening. none: no microphone found (flagged).
 * unchecked: this build has no microphone check.
 */
export type MicStatus = "waiting" | "listening" | "ok" | "quiet" | "none" | "unchecked";

/** waiting: before the test sound. asking: the sound played, waiting for the answer. none: no output found. */
export type SpeakerStatus = "waiting" | "asking" | "none";

export interface DeviceList {
  devices: DeviceInfo[];
  /** The device in use, in `devices`. */
  index: number;
}

export interface MachineState {
  camera: DeviceList & {
    status: CameraStatus;
    reason: CameraErrorReason | null;
    /** Failed checks so far, shown with the problem. */
    attempts: number;
    gestureAvailable: boolean;
    /** Whether the student may continue without a working camera (the exam's camera-unavailable policy). */
    rule: CameraRule;
  };
  mic: DeviceList & { status: MicStatus };
  speaker: DeviceList & {
    status: SpeakerStatus;
    /** Outputs the student said they could not hear, by deviceId. */
    tried: string[];
  };
  /** The student heard the sound and every device is settled: the result is handed on. */
  finished: boolean;
}

export type Event =
  | { type: "CAMERA_SCANNED"; cameras: DeviceInfo[] }
  | { type: "CAMERA_PASSED"; deviceId: string; gestureAvailable: boolean }
  | { type: "CAMERA_FAILED"; reason: CameraErrorReason }
  | { type: "SELECT_CAMERA"; index: number }
  | { type: "RETRY_CAMERA" }
  | { type: "SKIP_CAMERA" }
  | { type: "CAMERA_RULE"; rule: CameraRule }
  | { type: "MIC_SCANNED"; mics: DeviceInfo[] }
  | { type: "MIC_VOICE" }
  | { type: "MIC_QUIET" }
  | { type: "SELECT_MIC"; index: number }
  | { type: "SPEAKER_SCANNED"; outputs: DeviceInfo[] }
  | { type: "SPEAKER_PLAYED" }
  | { type: "SELECT_OUTPUT"; index: number }
  | { type: "NOT_HEARD" }
  | { type: "HEARD" };

/** What stops Continue right now; null when the student can go on. */
export type Blocker = "camera-checking" | "camera-failed" | "no-output" | "sound-not-played" | null;

const emptyList: DeviceList = { devices: [], index: 0 };

/** The starting state; `micCheck` when a microphone port exists. */
export function startState(micCheck: boolean, cameraRule: CameraRule = "optional"): MachineState {
  return {
    camera: { ...emptyList, status: "checking", reason: null, attempts: 0, gestureAvailable: false, rule: cameraRule },
    mic: { ...emptyList, status: micCheck ? "waiting" : "unchecked" },
    speaker: { ...emptyList, status: "waiting", tried: [] },
    finished: false,
  };
}
