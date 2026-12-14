/**
 * FR-37 · SCR-21 — the pure reducer of the one-screen device check.
 *
 * Only synchronous state changes: no devices, speech or timers (the hook does those). The invariant that matters:
 * **the check finishes only when the camera passed or was skipped, and the student heard the test sound on an output
 * in this run** (spec §3 "Rules", AC4).
 */
import type { Blocker, DeviceCheckResult, Event, MachineState } from "./types";

export function reduce(state: MachineState, event: Event): MachineState {
  if (state.finished) return state;
  return settleSpeaker(apply(state, event));
}

function apply(state: MachineState, event: Event): MachineState {
  const { camera, mic, speaker } = state;

  switch (event.type) {
    case "CAMERA_SCANNED":
      return { ...state, camera: { ...camera, devices: event.cameras } };
    case "CAMERA_PASSED": {
      if (camera.status !== "checking") return state;
      const found = camera.devices.findIndex((device) => device.deviceId === event.deviceId);
      return settleMic({
        ...state,
        camera: { ...camera, status: "ok", reason: null, index: found < 0 ? camera.index : found, gestureAvailable: event.gestureAvailable },
      });
    }
    case "CAMERA_FAILED":
      if (camera.status !== "checking") return state;
      return settleMic({ ...state, camera: { ...camera, status: "failed", reason: event.reason, attempts: camera.attempts + 1 } });
    case "SELECT_CAMERA":
      if (!inRange(camera.devices, event.index)) return state;
      return { ...state, camera: { ...camera, index: event.index, status: "checking", reason: null } };
    case "RETRY_CAMERA":
      // Scan again from the system default: a camera plugged in since then is found too.
      if (camera.status !== "failed" && camera.status !== "skipped") return state;
      return { ...state, camera: { ...camera, index: 0, status: "checking", reason: null } };
    case "SKIP_CAMERA":
      // Without a camera the exam is answered with the keyboard (TD-04). An exam that requires one offers no way on.
      if (camera.status !== "failed" || camera.rule === "required") return state;
      return settleMic({ ...state, camera: { ...camera, status: "skipped", gestureAvailable: false } });

    case "CAMERA_RULE":
      // A camera skipped under a rule that no longer allows it has its problem back.
      if (event.rule === "required" && camera.status === "skipped")
        return { ...state, camera: { ...camera, rule: event.rule, status: "failed" } };
      return { ...state, camera: { ...camera, rule: event.rule } };

    case "MIC_SCANNED":
      if (mic.status === "unchecked") return state;
      if (event.mics.length === 0) return { ...state, mic: { devices: [], index: 0, status: "none" } };
      return settleMic({ ...state, mic: { ...mic, devices: event.mics, index: 0 } });
    case "MIC_VOICE":
      if (mic.status !== "listening" && mic.status !== "quiet") return state;
      return { ...state, mic: { ...mic, status: "ok" } };
    case "MIC_QUIET":
      if (mic.status !== "listening") return state;
      return { ...state, mic: { ...mic, status: "quiet" } };
    case "SELECT_MIC":
      if (!inRange(mic.devices, event.index)) return state;
      return settleMic({ ...state, mic: { ...mic, index: event.index, status: "waiting" } });

    case "SPEAKER_SCANNED": {
      if (event.outputs.length === 0) return { ...state, speaker: { ...speaker, devices: [], index: 0, status: "none" } };
      // Listing again keeps the output in use when it is still there.
      const kept = event.outputs.findIndex((output) => output.deviceId === speaker.devices[speaker.index]?.deviceId);
      const status = speaker.status === "none" ? "waiting" : speaker.status;
      return { ...state, speaker: { ...speaker, devices: event.outputs, index: Math.max(0, kept), status } };
    }
    case "SPEAKER_PLAYED":
      // The student asked for the sound without waiting for the microphone (it keeps listening).
      if (speaker.status === "none" || speaker.devices.length === 0 || camera.status === "checking") return state;
      return { ...state, speaker: { ...speaker, status: "asking" } };
    case "SELECT_OUTPUT":
      if (!inRange(speaker.devices, event.index)) return state;
      return { ...state, speaker: { ...speaker, index: event.index } };
    case "NOT_HEARD": {
      if (speaker.status !== "asking") return state;
      const current = speaker.devices[speaker.index];
      const tried = current && !speaker.tried.includes(current.deviceId) ? [...speaker.tried, current.deviceId] : speaker.tried;
      return { ...state, speaker: { ...speaker, tried, index: (speaker.index + 1) % speaker.devices.length } };
    }
    case "HEARD":
      return blocker(state) === null ? { ...state, finished: true } : state;
    default:
      return state;
  }
}

/** Why Continue cannot finish the check yet, in the order the student meets them; null when it can. */
export function blocker(state: MachineState): Blocker {
  if (state.camera.status === "checking") return "camera-checking";
  if (state.camera.status === "failed") return "camera-failed";
  if (state.speaker.status === "none") return "no-output";
  if (state.speaker.status !== "asking") return "sound-not-played";
  return null;
}

/** The microphone listens once the camera has settled (passed, failed or skipped) and there is one to listen to. */
function settleMic(state: MachineState): MachineState {
  const { mic, camera } = state;
  if (mic.status !== "waiting" || mic.devices.length === 0 || camera.status === "checking") return state;
  return { ...state, mic: { ...mic, status: "listening" } };
}

/**
 * The test sound plays (the speakers start asking) once the microphone has had its turn: it heard a voice, gave up
 * waiting, or there is none. Done in the same step as the change that allowed it, so one announcement covers both.
 */
function settleSpeaker(state: MachineState): MachineState {
  return soundDue(state) ? { ...state, speaker: { ...state.speaker, status: "asking" } } : state;
}

function soundDue(state: MachineState): boolean {
  return (
    state.speaker.status === "waiting" &&
    state.speaker.devices.length > 0 &&
    state.camera.status !== "checking" &&
    ["ok", "quiet", "none", "unchecked"].includes(state.mic.status)
  );
}

export function resultOf(state: MachineState): DeviceCheckResult {
  const { camera, mic, speaker } = state;
  const cameraOk = camera.status === "ok";
  return {
    cameraDeviceId: cameraOk ? (camera.devices[camera.index]?.deviceId ?? null) : null,
    cameraProblem: cameraOk ? null : camera.reason,
    gestureAvailable: cameraOk && camera.gestureAvailable,
    audioOutputDeviceId: speaker.devices[speaker.index]?.deviceId ?? null,
    microphoneDeviceId: mic.status === "ok" ? (mic.devices[mic.index]?.deviceId ?? null) : null,
    microphoneOk: mic.status === "unchecked" ? null : mic.status === "ok",
  };
}

function inRange(list: unknown[], index: number) {
  return Number.isInteger(index) && index >= 0 && index < list.length;
}
