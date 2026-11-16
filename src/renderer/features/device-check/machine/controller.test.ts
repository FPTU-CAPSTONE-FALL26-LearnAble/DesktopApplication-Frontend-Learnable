import { describe, expect, it } from "vitest";
import { createController, type ControllerCopy } from "./controller";
import { reduce } from "./deviceCheckMachine";
import {
  initialState,
  type CameraProbeResult,
  type DeviceInfo,
  type Event,
  type MachineState,
  type Ports,
} from "./types";

const copy: ControllerCopy = {
  checkingCamera: "checking",
  deviceSwitch: (label, index, total) => `${label} ${index}/${total}`,
  outputPlaying: (label, index, total) => `${label} ${index}/${total}`,
};

const cam = (id: string): DeviceInfo => ({ deviceId: id, label: `cam ${id}` });
const out = (id: string): DeviceInfo => ({ deviceId: id, label: `out ${id}` });

/** Hộp thử: trạng thái thật (reduce), ports fake, ghi lại thông báo + loa đã phát. */
function harness(opts: {
  cameras?: DeviceInfo[];
  probe?: (deviceId: string) => CameraProbeResult;
  outputs?: DeviceInfo[];
}) {
  let state: MachineState = initialState;
  const announcements: string[] = [];
  const played: string[] = [];

  const ports: Ports = {
    camera: {
      list: async () => opts.cameras ?? [],
      probe: async (id) =>
        opts.probe?.(id) ?? { ok: true, gestureAvailable: true },
    },
    audio: {
      list: async () => opts.outputs ?? [],
      playTone: async (id) => {
        played.push(id);
      },
      stop: () => {},
    },
    announce: (message) => announcements.push(message),
  };

  const dispatch = (event: Event) => {
    state = reduce(state, event);
  };
  const controller = createController({
    ports,
    dispatch,
    getState: () => state,
    copy,
  });

  return {
    controller,
    dispatch,
    announcements,
    played,
    get state() {
      return state;
    },
  };
}

/** Đưa máy tới `audio` theo đường hợp lệ (camera đã đạt). */
function toAudio(h: ReturnType<typeof harness>) {
  h.dispatch({ type: "CONFIRM" }); // intro → camera
  h.dispatch({ type: "CAMERA_PASSED", deviceId: "c1", gestureAvailable: true });
  h.dispatch({ type: "CONFIRM" }); // cameraOk → audio
}

describe("device check controller (simulated devices)", () => {
  it("không có camera → cameraError 'no-camera'", async () => {
    const h = harness({ cameras: [] });
    h.dispatch({ type: "CONFIRM" });
    await h.controller.startCamera();
    expect(h.state.phase).toBe("cameraError");
    expect(h.state.context.errorReason).toBe("no-camera");
  });

  it("2 camera (cái đầu lỗi) → tự chọn cái chạy được, đạt", async () => {
    const h = harness({
      cameras: [cam("c1"), cam("c2")],
      probe: (id) =>
        id === "c1"
          ? { ok: false, reason: "no-image" }
          : { ok: true, gestureAvailable: true },
    });
    h.dispatch({ type: "CONFIRM" });
    await h.controller.startCamera();
    expect(h.state.phase).toBe("cameraOk");
    expect(h.state.context.result.cameraDeviceId).toBe("c2");
  });

  it("không thấy người → cameraError 'no-person'", async () => {
    const h = harness({
      cameras: [cam("c1")],
      probe: () => ({ ok: false, reason: "no-person" }),
    });
    h.dispatch({ type: "CONFIRM" });
    await h.controller.startCamera();
    expect(h.state.phase).toBe("cameraError");
    expect(h.state.context.errorReason).toBe("no-person");
  });

  it("model bàn tay không chạy → gestureAvailable=false nhưng vẫn đạt (spec §4.3)", async () => {
    const h = harness({
      cameras: [cam("c1")],
      probe: () => ({ ok: true, gestureAvailable: false }),
    });
    h.dispatch({ type: "CONFIRM" });
    await h.controller.startCamera();
    expect(h.state.phase).toBe("cameraOk");
    expect(h.state.context.result.gestureAvailable).toBe(false);
  });

  it("3 loa: Ctrl+2 hai lần rồi Ctrl+1 → đạt ở loa 3, đọc từng lần đổi", async () => {
    const h = harness({ outputs: [out("o1"), out("o2"), out("o3")] });
    toAudio(h);
    await h.controller.startAudio(); // phát o1
    h.dispatch({ type: "NOT_HEARD" });
    await h.controller.playCurrentOutput(); // o2
    h.dispatch({ type: "NOT_HEARD" });
    await h.controller.playCurrentOutput(); // o3
    h.dispatch({ type: "HEARD" });

    expect(h.state.phase).toBe("done");
    expect(h.state.context.result.audioOutputDeviceId).toBe("o3");
    expect(h.played).toEqual(["o1", "o2", "o3"]);
    expect(h.announcements).toEqual(
      expect.arrayContaining(["out o1 1/3", "out o2 2/3", "out o3 3/3"]),
    );
  });

  it("2 loa: Ctrl+2 hai lần → audioError, đã thử 2/2", async () => {
    const h = harness({ outputs: [out("o1"), out("o2")] });
    toAudio(h);
    await h.controller.startAudio();
    h.dispatch({ type: "NOT_HEARD" });
    await h.controller.playCurrentOutput();
    h.dispatch({ type: "NOT_HEARD" }); // hết loa → audioError
    expect(h.state.phase).toBe("audioError");
    expect(h.state.context.outputsTried).toHaveLength(2);
    expect(h.state.context.outputs).toHaveLength(2);
  });

  it("không có loa → audioError ngay, không hỏi", async () => {
    const h = harness({ outputs: [] });
    toAudio(h);
    await h.controller.startAudio();
    expect(h.state.phase).toBe("audioError");
    expect(h.state.context.errorReason).toBe("no-output");
    expect(h.played).toHaveLength(0);
  });

  it("đổi camera (Ctrl+→) dò đúng nguồn đang chọn và đọc 'N / M'", async () => {
    const h = harness({
      cameras: [cam("c1"), cam("c2")],
      probe: () => ({ ok: true, gestureAvailable: true }),
    });
    h.dispatch({ type: "CONFIRM" });
    h.dispatch({ type: "CAMERA_SCANNED", cameras: [cam("c1"), cam("c2")] });
    h.dispatch({ type: "CAMERA_PASSED", deviceId: "c1", gestureAvailable: true });
    h.dispatch({ type: "SWITCH_NEXT" }); // cameraOk → camera, index 1
    await h.controller.switchCamera();
    expect(h.state.context.result.cameraDeviceId).toBe("c2");
    expect(h.announcements).toEqual(expect.arrayContaining(["cam c2 2/2"]));
  });

  it("BẤT BIẾN: camera lỗi rồi CONFIRM không dẫn tới audio/done", async () => {
    const h = harness({ cameras: [cam("c1")], probe: () => ({ ok: false, reason: "no-image" }) });
    h.dispatch({ type: "CONFIRM" });
    await h.controller.startCamera(); // cameraError
    h.dispatch({ type: "CONFIRM" }); // retry → camera, KHÔNG phải audio
    expect(h.state.phase).toBe("camera");
  });
});
