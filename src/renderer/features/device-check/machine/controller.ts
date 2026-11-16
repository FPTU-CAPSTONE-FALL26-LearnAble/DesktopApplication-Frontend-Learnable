/**
 * FR-37 · SCR-21 — controller BẤT ĐỒNG BỘ điều phối thiết bị quanh reducer thuần.
 *
 * Controller gọi các port (camera / loa) rồi `dispatch` sự kiện kết quả, và phát
 * thông báo thiết bị ("‹tên›, N / M") qua `announce`. Nó KHÔNG giữ trạng thái —
 * đọc trạng thái mới nhất qua `getState`, nên khi ghép với reducer, mọi kịch bản
 * thiết bị mô phỏng là tất định (test không cần camera/loa thật).
 */
import { createDebugLogger } from "@/lib/debug";
import type {
  CameraErrorReason,
  Event,
  MachineState,
  Ports,
} from "./types";

const log = createDebugLogger("device-check");

/** Lời đọc do controller phát (phần còn lại các màn tự đọc theo phase). */
export interface ControllerCopy {
  /** "Đang kiểm tra camera, vui lòng đợi." (spec §8, màn 02). */
  checkingCamera: string;
  /** "‹tên thiết bị›, N / M." (spec §8 "Device switch"). */
  deviceSwitch(label: string, index: number, total: number): string;
  /**
   * Said each time the test sound starts on an output: the question itself, naming the output. Without it the
   * device-switch line is said, which drowns the question out.
   */
  outputPlaying?(label: string, index: number, total: number): string;
}

export interface Controller {
  /** Vào `camera`: quét nguồn, dò lần lượt tới khi 1 nguồn đạt (spec §4.3). */
  startCamera(): Promise<void>;
  /** Sau khi đổi nguồn (Ctrl+←/→): dò đúng camera đang chọn (spec §4.5). */
  switchCamera(): Promise<void>;
  /** Vào `audio`: liệt kê loa; không có → audioError; có → đọc + phát loa hiện tại. */
  startAudio(): Promise<void>;
  /** Phát lại loa đang chọn (sau NOT_HEARD / đổi loa / REPEAT). */
  playCurrentOutput(): Promise<void>;
}

export function createController(opts: {
  ports: Ports;
  dispatch: (event: Event) => void;
  getState: () => MachineState;
  copy: ControllerCopy;
  /** Whether to check for hand gestures; false when the university disabled gesture input. Defaults to true. */
  gestureInput?: () => Promise<boolean>;
}): Controller {
  const { ports, dispatch, getState, copy } = opts;
  const probe = async (deviceId: string) =>
    ports.camera.probe(deviceId, { gesture: opts.gestureInput ? await opts.gestureInput() : true });

  async function startCamera(): Promise<void> {
    log("startCamera: quét nguồn camera");
    ports.announce(copy.checkingCamera);
    const cameras = await ports.camera.list();
    dispatch({ type: "CAMERA_SCANNED", cameras });
    if (cameras.length === 0) {
      log("startCamera: không có camera → cameraError");
      dispatch({ type: "CAMERA_FAILED", reason: "no-camera" });
      return;
    }
    // Dò lần lượt (mặc định OS trước); nguồn đầu tiên đạt là thắng (spec §4.3).
    let lastReason: CameraErrorReason = "no-image";
    for (const camera of cameras) {
      const result = await probe(camera.deviceId);
      if (result.ok) {
        log("startCamera: đạt ở", camera.label);
        dispatch({
          type: "CAMERA_PASSED",
          deviceId: camera.deviceId,
          gestureAvailable: result.gestureAvailable,
        });
        return;
      }
      lastReason = result.reason;
    }
    log("startCamera: mọi nguồn lỗi →", lastReason);
    dispatch({ type: "CAMERA_FAILED", reason: lastReason });
  }

  async function switchCamera(): Promise<void> {
    const { context } = getState();
    const camera = context.cameras[context.cameraIndex];
    if (!camera) return;
    ports.announce(
      copy.deviceSwitch(camera.label, context.cameraIndex + 1, context.cameras.length),
    );
    const result = await probe(camera.deviceId);
    if (result.ok)
      dispatch({
        type: "CAMERA_PASSED",
        deviceId: camera.deviceId,
        gestureAvailable: result.gestureAvailable,
      });
    else dispatch({ type: "CAMERA_FAILED", reason: result.reason });
  }

  async function startAudio(): Promise<void> {
    log("startAudio: liệt kê loa");
    const outputs = await ports.audio.list();
    dispatch({ type: "AUDIO_SCANNED", outputs });
    if (outputs.length === 0) {
      log("startAudio: không có loa → audioError");
      dispatch({ type: "AUDIO_NO_DEVICE" });
      return;
    }
    await playCurrentOutput();
  }

  async function playCurrentOutput(): Promise<void> {
    const { context } = getState();
    const output = context.outputs[context.outputIndex];
    if (!output) return;
    log("playCurrentOutput:", output.label, context.outputIndex + 1, "/", context.outputs.length);
    const say = copy.outputPlaying ?? copy.deviceSwitch;
    ports.announce(say(output.label, context.outputIndex + 1, context.outputs.length));
    await ports.audio.playTone(output.deviceId);
  }

  return { startCamera, switchCamera, startAudio, playCurrentOutput };
}
