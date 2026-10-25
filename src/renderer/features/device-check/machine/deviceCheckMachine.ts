/**
 * FR-37 · SCR-21 — reducer THUẦN của luồng device check (spec §3).
 *
 * Chỉ chuyển trạng thái đồng bộ, không gọi thiết bị, không nói, không hẹn giờ.
 * Mọi tác dụng phụ (dò camera, phát âm, đọc aria-live, đếm ngược) do controller
 * lo. Bất biến quan trọng: **chỉ tới `done` khi camera VÀ loa đều đạt trong
 * lượt này** (spec §3 "Rules", AC4).
 */
import type { Context, Event, MachineState, Phase } from "./types";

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
          return at("audio", context);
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
        return at("audio", {
          ...context,
          errorReason: null,
          cameraSkipped: true,
          result: { ...context.result, cameraDeviceId: null, gestureAvailable: false },
        });
      return state;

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
            result: { ...context.result, audioOutputDeviceId: output.deviceId },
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
      // Thử lại → reset danh sách loa đã thử (spec §3).
      if (event.type === "CONFIRM")
        return at("audio", {
          ...context,
          outputsTried: [],
          outputIndex: 0,
          errorReason: null,
          audioAttempts: context.audioAttempts + 1,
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
