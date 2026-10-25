import { describe, expect, it } from "vitest";
import { reduce } from "./deviceCheckMachine";
import { initialState, type DeviceInfo, type Event, type MachineState } from "./types";

/** Chạy một chuỗi sự kiện qua reducer. */
function run(start: MachineState, events: Event[]): MachineState {
  return events.reduce(reduce, start);
}

const cam = (id: string): DeviceInfo => ({ deviceId: id, label: `cam ${id}` });
const out = (id: string): DeviceInfo => ({ deviceId: id, label: `out ${id}` });

/** Trạng thái ở `audio` sau khi camera đã đạt (đường đi hợp lệ tới audio). */
function atAudio(outputs: DeviceInfo[]): MachineState {
  const scanned = run(initialState, [
    { type: "CONFIRM" }, // intro → camera
    { type: "CAMERA_PASSED", deviceId: "c1", gestureAvailable: true },
    { type: "CONFIRM" }, // cameraOk → audio
  ]);
  return reduce(scanned, { type: "AUDIO_SCANNED", outputs });
}

describe("deviceCheckMachine reducer", () => {
  it("bắt đầu ở intro", () => {
    expect(initialState.phase).toBe("intro");
  });

  it("cameraError --SKIP_CAMERA--> audio, rồi HEARD vẫn tới done không có camera", () => {
    const failed = run(initialState, [
      { type: "CONFIRM" },
      { type: "CAMERA_FAILED", reason: "no-camera" },
      { type: "SKIP_CAMERA" },
    ]);
    expect(failed.phase).toBe("audio");
    expect(failed.context.cameraSkipped).toBe(true);
    expect(failed.context.result).toMatchObject({ cameraDeviceId: null, gestureAvailable: false });
    const done = run(failed, [
      { type: "AUDIO_SCANNED", outputs: [out("o1")] },
      { type: "HEARD" },
    ]);
    expect(done.phase).toBe("done");
    expect(done.context.result.audioOutputDeviceId).toBe("o1");
  });

  it("SKIP_CAMERA chỉ có tác dụng ở cameraError", () => {
    expect(reduce(initialState, { type: "SKIP_CAMERA" })).toBe(initialState);
  });

  it("intro --CONFIRM--> camera", () => {
    expect(reduce(initialState, { type: "CONFIRM" }).phase).toBe("camera");
  });

  it("camera --CAMERA_PASSED--> cameraOk và lưu thiết bị", () => {
    const s = run(initialState, [
      { type: "CONFIRM" },
      { type: "CAMERA_PASSED", deviceId: "c1", gestureAvailable: false },
    ]);
    expect(s.phase).toBe("cameraOk");
    expect(s.context.result.cameraDeviceId).toBe("c1");
    expect(s.context.result.gestureAvailable).toBe(false);
  });

  it("camera --CAMERA_FAILED--> cameraError, tăng cameraAttempts, giữ lý do", () => {
    const s = run(initialState, [
      { type: "CONFIRM" },
      { type: "CAMERA_FAILED", reason: "no-person" },
    ]);
    expect(s.phase).toBe("cameraError");
    expect(s.context.errorReason).toBe("no-person");
    expect(s.context.cameraAttempts).toBe(1);
  });

  it("cameraError --CONFIRM--> camera (thử lại từ index 0)", () => {
    const s = run(initialState, [
      { type: "CONFIRM" },
      { type: "CAMERA_FAILED", reason: "no-image" },
      { type: "CONFIRM" },
    ]);
    expect(s.phase).toBe("camera");
    expect(s.context.cameraIndex).toBe(0);
    expect(s.context.errorReason).toBeNull();
  });

  it("đổi camera ở cameraOk quay lại camera với index quấn vòng", () => {
    let s = run(initialState, [
      { type: "CONFIRM" },
      { type: "CAMERA_SCANNED", cameras: [cam("a"), cam("b")] },
      { type: "CAMERA_PASSED", deviceId: "a", gestureAvailable: true },
    ]);
    s = reduce(s, { type: "SWITCH_NEXT" });
    expect(s.phase).toBe("camera");
    expect(s.context.cameraIndex).toBe(1);
    s = reduce(s, { type: "SWITCH_NEXT" }); // quấn vòng về 0
    expect(s.context.cameraIndex).toBe(0);
  });

  it("SELECT_CAMERA chọn trực tiếp chỉ số hợp lệ, quay lại camera", () => {
    let s = run(initialState, [
      { type: "CONFIRM" },
      { type: "CAMERA_SCANNED", cameras: [cam("a"), cam("b"), cam("c")] },
      { type: "CAMERA_PASSED", deviceId: "a", gestureAvailable: true },
    ]);
    s = reduce(s, { type: "SELECT_CAMERA", index: 2 });
    expect(s.phase).toBe("camera");
    expect(s.context.cameraIndex).toBe(2);
    // chỉ số ngoài phạm vi bị bỏ qua
    expect(reduce(s, { type: "SELECT_CAMERA", index: 9 })).toBe(s);
  });

  it("SELECT_OUTPUT chọn trực tiếp loa", () => {
    let s = atAudio([out("o1"), out("o2"), out("o3")]);
    s = reduce(s, { type: "SELECT_OUTPUT", index: 2 });
    expect(s.phase).toBe("audio");
    expect(s.context.outputIndex).toBe(2);
    expect(reduce(s, { type: "SELECT_OUTPUT", index: 9 })).toBe(s);
  });

  it("audio --HEARD--> done, lưu loa đang chọn", () => {
    const s = reduce(atAudio([out("o1")]), { type: "HEARD" });
    expect(s.phase).toBe("done");
    expect(s.context.result.audioOutputDeviceId).toBe("o1");
  });

  it("3 loa: NOT_HEARD hai lần rồi HEARD → đạt ở loa thứ ba", () => {
    let s = atAudio([out("o1"), out("o2"), out("o3")]);
    s = reduce(s, { type: "NOT_HEARD" }); // o1 → o2
    expect(s.context.outputIndex).toBe(1);
    s = reduce(s, { type: "NOT_HEARD" }); // o2 → o3
    expect(s.context.outputIndex).toBe(2);
    s = reduce(s, { type: "HEARD" });
    expect(s.phase).toBe("done");
    expect(s.context.result.audioOutputDeviceId).toBe("o3");
  });

  it("2 loa: NOT_HEARD hai lần → audioError 'đã thử 2/2'", () => {
    let s = atAudio([out("o1"), out("o2")]);
    s = reduce(s, { type: "NOT_HEARD" });
    s = reduce(s, { type: "NOT_HEARD" });
    expect(s.phase).toBe("audioError");
    expect(s.context.errorReason).toBe("none-heard");
    expect(s.context.outputsTried).toHaveLength(2);
    expect(s.context.outputs).toHaveLength(2);
  });

  it("không có loa → AUDIO_NO_DEVICE → audioError ngay", () => {
    const s = reduce(atAudio([]), { type: "AUDIO_NO_DEVICE" });
    expect(s.phase).toBe("audioError");
    expect(s.context.errorReason).toBe("no-output");
  });

  it("audioError --CONFIRM--> audio, reset danh sách đã thử + tăng audioAttempts", () => {
    let s = atAudio([out("o1"), out("o2")]);
    s = reduce(s, { type: "NOT_HEARD" });
    s = reduce(s, { type: "NOT_HEARD" });
    s = reduce(s, { type: "CONFIRM" });
    expect(s.phase).toBe("audio");
    expect(s.context.outputsTried).toHaveLength(0);
    expect(s.context.outputIndex).toBe(0);
    expect(s.context.audioAttempts).toBe(1);
  });

  it("BẤT BIẾN: không thể tới done khi camera chưa đạt", () => {
    // Ép vào audio nhưng result.cameraDeviceId vẫn null.
    const forced: MachineState = {
      phase: "audio",
      context: { ...initialState.context, outputs: [out("o1")] },
    };
    const s = reduce(forced, { type: "HEARD" });
    expect(s.phase).toBe("audio"); // bị chặn
  });

  it("BẤT BIẾN: HEARD ở intro bị bỏ qua, không nhảy done", () => {
    expect(reduce(initialState, { type: "HEARD" }).phase).toBe("intro");
  });
});
