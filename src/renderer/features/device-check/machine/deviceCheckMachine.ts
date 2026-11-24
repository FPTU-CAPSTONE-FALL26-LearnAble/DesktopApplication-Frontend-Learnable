/**
 * FR-37 · SCR-21 — reducer THUẦN của luồng device check (spec §3).
 *
 * Chỉ chuyển trạng thái đồng bộ, không gọi thiết bị, không nói, không hẹn giờ.
 * Mọi tác dụng phụ (dò camera, phát âm, đọc aria-live, đếm ngược) do controller
 * lo. Bất biến quan trọng: **chỉ tới `done` khi camera VÀ loa đều đạt trong
 * lượt này** (spec §3 "Rules", AC4).
 */
import { MAX_SILENT_RECORDINGS, type Context, type Event, type MachineState, type Phase } from "./types";

export function reduce(state: MachineState, event: Event): MachineState {
  const { phase, context } = state;

  switch (phase) {
    case "intro":
      // REPEAT và các sự kiện khác: controller đọc lại lời dẫn, trạng thái giữ nguyên.
      if (event.type === "CONFIRM") return at("camera", context);
      return state;

    case "camera":
      switch (event.type) {
        case "CAMERA_SCANNED":
          return at("camera", { ...context, cameras: event.cameras });
        case "CAMERA_PASSED":
          return at("cameraOk", {
            ...context,
            errorReason: null,
            result: {
              ...context.result,
              cameraDeviceId: event.deviceId,
              gestureAvailable: event.gestureAvailable,
            },
          });
        case "CAMERA_FAILED":
          return at("cameraError", {
            ...context,
            errorReason: event.reason,
            cameraAttempts: context.cameraAttempts + 1,
          });
        case "SWITCH_PREV":
          return switchCamera(state, -1);
        case "SWITCH_NEXT":
          return switchCamera(state, +1);
        case "SELECT_CAMERA":
          return selectCamera(state, event.index);
        default:
          return state;
      }

    case "cameraOk":
      switch (event.type) {
        case "CONFIRM":
          return at(soundStep(context), context);
        case "SWITCH_PREV":
          return switchCamera(state, -1);
        case "SWITCH_NEXT":
          return switchCamera(state, +1);
        case "SELECT_CAMERA":
          return selectCamera(state, event.index);
        default:
          return state;
      }

    case "cameraError":
      // Thử lại từ camera mặc định (spec §3: CONFIRM → camera).
      if (event.type === "CONFIRM")
        return at("camera", { ...context, cameraIndex: 0, errorReason: null });
      // Không camera vẫn thi được bằng bàn phím; phiên bị gắn cờ (TD-04).
      if (event.type === "SKIP_CAMERA")
        return at(soundStep(context), {
          ...context,
          errorReason: null,
          cameraSkipped: true,
          result: { ...context.result, cameraDeviceId: null, gestureAvailable: false },
        });
      return state;

    case "micPrepare":
      switch (event.type) {
        case "MIC_SCANNED":
          return at("micPrepare", { ...context, mics: event.mics, outputs: event.outputs, micIndex: 0 });
        case "MIC_NONE":
          return toneOnly(context);
        case "CONFIRM":
          return context.mics[context.micIndex] ? at("recording", context) : state;
        case "SWITCH_PREV":
          return switchMic(state, -1);
        case "SWITCH_NEXT":
          return switchMic(state, +1);
        case "SELECT_MIC":
          return selectMic(state, event.index);
        default:
          return state;
      }

    case "recording":
      if (event.type !== "RECORDED") return state;
      if (event.voiced) return at("playback", { ...context, micAttempts: 0 });
      if (context.micAttempts + 1 >= MAX_SILENT_RECORDINGS)
        return toneOnly({ ...context, micAttempts: context.micAttempts + 1 });
      return at("noVoice", { ...context, micAttempts: context.micAttempts + 1 });

    case "playback":
      switch (event.type) {
        case "HEARD": {
          const output = context.outputs[context.outputIndex];
          const mic = context.mics[context.micIndex];
          const cameraDecided = Boolean(context.result.cameraDeviceId) || context.cameraSkipped;
          if (!cameraDecided || !output || !mic) return state;
          return at("done", {
            ...context,
            result: { ...context.result, audioOutputDeviceId: output.deviceId, microphoneDeviceId: mic.deviceId, microphoneOk: true },
          });
        }
        // Not heard: the tone tells a speaker problem from a microphone problem.
        case "NOT_HEARD":
          return toneOnly(context);
        case "SWITCH_PREV":
          return switchOutputIn(state, -1);
        case "SWITCH_NEXT":
          return switchOutputIn(state, +1);
        case "SELECT_OUTPUT":
          return selectOutputIn(state, event.index);
        default:
          return state;
      }

    case "noVoice":
      switch (event.type) {
        case "CONFIRM":
          return at("recording", context);
        case "TONE_ONLY":
          return toneOnly(context);
        case "SWITCH_PREV":
          return switchMic(state, -1);
        case "SWITCH_NEXT":
          return switchMic(state, +1);
        case "SELECT_MIC":
          return selectMic(state, event.index);
        default:
          return state;
      }

    case "audio":
      switch (event.type) {
        case "AUDIO_SCANNED":
          return at("audio", { ...context, outputs: event.outputs });
        case "AUDIO_NO_DEVICE":
          return at("audioError", { ...context, errorReason: "no-output" });
        case "HEARD": {
          const output = context.outputs[context.outputIndex];
          // Bất biến: không sang done nếu camera chưa đạt (trừ khi SV đã chọn bỏ
          // camera) hoặc chưa có loa hiện tại.
          const cameraDecided = Boolean(context.result.cameraDeviceId) || context.cameraSkipped;
          if (!cameraDecided || !output) return state;
          return at("done", {
            ...context,
            result: {
              ...context.result,
              audioOutputDeviceId: output.deviceId,
              // Only the tone was heard: with a microphone check, the microphone did not work.
              microphoneDeviceId: null,
              microphoneOk: context.micCheck ? false : null,
            },
          });
        }
        case "NOT_HEARD":
          return tryNextOutput(state);
        case "SWITCH_PREV":
          return switchOutput(state, -1);
        case "SWITCH_NEXT":
          return switchOutput(state, +1);
        case "SELECT_OUTPUT":
          return selectOutput(state, event.index);
        default:
          return state;
      }

    case "audioError":
      // Thử lại → reset danh sách loa đã thử (spec §3). With a microphone check, the whole sound step starts again.
      if (event.type === "CONFIRM")
        return at(context.micCheck ? "micPrepare" : "audio", {
          ...context,
          outputsTried: [],
          outputIndex: 0,
          errorReason: null,
          audioAttempts: context.audioAttempts + 1,
          micAttempts: 0,
          micFailed: false,
        });
      return state;

    case "done":
      // Trạng thái cuối: CONFIRM / COUNTDOWN_DONE là tín hiệu điều hướng (route lo).
      return state;

    default:
      return state;
  }
}

function at(phase: Phase, context: Context): MachineState {
  return { phase, context };
}

/** After the camera: record the voice first when there is a microphone check, else the tone. */
function soundStep(context: Context): Phase {
  return context.micCheck ? "micPrepare" : "audio";
}

/** The microphone did not work (or there is none): the tone checks the speakers on their own. */
function toneOnly(context: Context): MachineState {
  return at("audio", { ...context, micFailed: true });
}

function switchMic(state: MachineState, delta: number): MachineState {
  const { context } = state;
  if (context.mics.length === 0) return state;
  return at(state.phase, { ...context, micIndex: wrap(context.micIndex + delta, context.mics.length) });
}

function selectMic(state: MachineState, index: number): MachineState {
  const { context } = state;
  if (index < 0 || index >= context.mics.length) return state;
  return at(state.phase, { ...context, micIndex: index });
}

/** Playback: another output plays the same recording again; the phase stays. */
function switchOutputIn(state: MachineState, delta: number): MachineState {
  const { context } = state;
  if (context.outputs.length === 0) return state;
  return at(state.phase, { ...context, outputIndex: wrap(context.outputIndex + delta, context.outputs.length) });
}

function selectOutputIn(state: MachineState, index: number): MachineState {
  const { context } = state;
  if (index < 0 || index >= context.outputs.length) return state;
  return at(state.phase, { ...context, outputIndex: index });
}

/** Đổi camera → quay lại `camera` để controller dò lại nguồn vừa chọn (spec §4.5). */
function switchCamera(state: MachineState, delta: number): MachineState {
  const { context } = state;
  if (context.cameras.length === 0) return state;
  const cameraIndex = wrap(context.cameraIndex + delta, context.cameras.length);
  return at("camera", { ...context, cameraIndex, errorReason: null });
}

/** Chọn camera trực tiếp (qua <select>) → quay lại `camera` để controller dò lại. */
function selectCamera(state: MachineState, index: number): MachineState {
  const { context } = state;
  if (index < 0 || index >= context.cameras.length) return state;
  return at("camera", { ...context, cameraIndex: index, errorReason: null });
}

/** Chọn loa trực tiếp (qua <select>) → ở lại `audio`, controller phát lại. */
function selectOutput(state: MachineState, index: number): MachineState {
  const { context } = state;
  if (index < 0 || index >= context.outputs.length) return state;
  return at("audio", { ...context, outputIndex: index });
}

/** Đổi loa → ở lại `audio`, controller phát lại trên loa mới (spec §5.3). */
function switchOutput(state: MachineState, delta: number): MachineState {
  const { context } = state;
  if (context.outputs.length === 0) return state;
  const outputIndex = wrap(context.outputIndex + delta, context.outputs.length);
  return at("audio", { ...context, outputIndex });
}

/**
 * "Không nghe thấy" → đánh dấu loa hiện tại đã thử, nhảy tới loa CHƯA thử kế
 * tiếp; hết loa → audioError "đã thử N / M" (spec §5.3).
 */
function tryNextOutput(state: MachineState): MachineState {
  const { context } = state;
  const current = context.outputs[context.outputIndex];
  const outputsTried = current
    ? [...context.outputsTried, current.deviceId]
    : context.outputsTried;
  const nextIndex = context.outputs.findIndex(
    (o) => !outputsTried.includes(o.deviceId),
  );
  if (nextIndex === -1)
    return at("audioError", {
      ...context,
      outputsTried,
      errorReason: "none-heard",
    });
  return at("audio", { ...context, outputsTried, outputIndex: nextIndex });
}

/** Chỉ số vòng (Ctrl+←/→ quấn vòng danh sách thiết bị). */
function wrap(index: number, length: number): number {
  return ((index % length) + length) % length;
}
