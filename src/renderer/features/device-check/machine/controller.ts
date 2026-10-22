/**
 * FR-37 · SCR-21 — controller BẤT ĐỒNG BỘ điều phối thiết bị quanh reducer thuần.
 *
 * Controller gọi các port (camera / loa) rồi `dispatch` sự kiện kết quả, và phát
 * thông báo thiết bị ("‹tên›, N / M") qua `announce`. Nó KHÔNG giữ trạng thái —
 * đọc trạng thái mới nhất qua `getState`, nên khi ghép với reducer, mọi kịch bản
 * thiết bị mô phỏng là tất định (test không cần camera/loa thật).
 */
import type {
  CameraErrorReason,
  Event,
  MachineState,
  Ports,
} from "./types";

/** Lời đọc do controller phát (phần còn lại các màn tự đọc theo phase). */
export interface ControllerCopy {
  /** "Đang kiểm tra camera, vui lòng đợi." (spec §8, màn 02). */
  checkingCamera: string;
  /** "‹tên thiết bị›, N / M." (spec §8 "Device switch"). */
  deviceSwitch(label: string, index: number, total: number): string;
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
}): Controller {
  const { ports, dispatch, getState, copy } = opts;

  async function startCamera(): Promise<void> {
    ports.announce(copy.checkingCamera);
    const cameras = await ports.camera.list();
    dispatch({ type: "CAMERA_SCANNED", cameras });
    if (cameras.length === 0) {
      dispatch({ type: "CAMERA_FAILED", reason: "no-camera" });
      return;
    }
    // Dò lần lượt (mặc định OS trước); nguồn đầu tiên đạt là thắng (spec §4.3).
    let lastReason: CameraErrorReason = "no-image";
    for (const camera of cameras) {
      const result = await ports.camera.probe(camera.deviceId);
      if (result.ok) {
        dispatch({
          type: "CAMERA_PASSED",
          deviceId: camera.deviceId,
          gestureAvailable: result.gestureAvailable,
        });
        return;
      }
      lastReason = result.reason;
    }
    dispatch({ type: "CAMERA_FAILED", reason: lastReason });
  }

  async function switchCamera(): Promise<void> {
    const { context } = getState();
    const camera = context.cameras[context.cameraIndex];
    if (!camera) return;
    ports.announce(
      copy.deviceSwitch(camera.label, context.cameraIndex + 1, context.cameras.length),
    );
    const result = await ports.camera.probe(camera.deviceId);
    if (result.ok)
      dispatch({
        type: "CAMERA_PASSED",
        deviceId: camera.deviceId,
        gestureAvailable: result.gestureAvailable,
      });
    else dispatch({ type: "CAMERA_FAILED", reason: result.reason });
  }

  async function startAudio(): Promise<void> {
    const outputs = await ports.audio.list();
    dispatch({ type: "AUDIO_SCANNED", outputs });
    if (outputs.length === 0) {
      dispatch({ type: "AUDIO_NO_DEVICE" });
      return;
    }
    await playCurrentOutput();
  }

  async function playCurrentOutput(): Promise<void> {
    const { context } = getState();
    const output = context.outputs[context.outputIndex];
    if (!output) return;
    ports.announce(
      copy.deviceSwitch(output.label, context.outputIndex + 1, context.outputs.length),
    );
    await ports.audio.playTone(output.deviceId);
  }

  return { startCamera, switchCamera, startAudio, playCurrentOutput };
}
