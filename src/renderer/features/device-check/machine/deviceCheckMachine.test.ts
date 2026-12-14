import { describe, expect, it } from "vitest";
import { blocker, reduce, resultOf } from "./deviceCheckMachine";
import { startState, type Event, type MachineState } from "./types";

const cam = (n: number) => ({ deviceId: `cam-${n}`, label: `Camera ${n}` });
const mic = (n: number) => ({ deviceId: `mic-${n}`, label: `Mic ${n}` });
const out = (n: number) => ({ deviceId: `out-${n}`, label: `Speaker ${n}` });
const run = (state: MachineState, ...events: Event[]) => events.reduce(reduce, state);

/** Both devices listed, camera passed on camera 1. */
function scanned(micCheck = true): MachineState {
  return run(
    startState(micCheck),
    { type: "CAMERA_SCANNED", cameras: [cam(1), cam(2)] },
    { type: "MIC_SCANNED", mics: [mic(1), mic(2)] },
    { type: "SPEAKER_SCANNED", outputs: [out(1), out(2)] },
  );
}

describe("one-screen device check", () => {
  it("listens to the microphone only once the camera has settled, then plays the sound", () => {
    let s = scanned();
    expect(s.mic.status).toBe("waiting");
    expect(s.speaker.status).toBe("waiting");
    s = reduce(s, { type: "CAMERA_PASSED", deviceId: "cam-2", gestureAvailable: true });
    expect(s.camera).toMatchObject({ status: "ok", index: 1 });
    expect(s.mic.status).toBe("listening");
    expect(s.speaker.status).toBe("waiting");
    s = reduce(s, { type: "MIC_VOICE" });
    expect(s.speaker.status).toBe("asking");
  });

  it("finishes on one answer once the sound has played, and reports every device", () => {
    const s = run(
      scanned(),
      { type: "CAMERA_PASSED", deviceId: "cam-1", gestureAvailable: true },
      { type: "MIC_VOICE" },
      { type: "HEARD" },
    );
    expect(s.finished).toBe(true);
    expect(resultOf(s)).toEqual({
      cameraDeviceId: "cam-1",
      cameraProblem: null,
      gestureAvailable: true,
      audioOutputDeviceId: "out-1",
      microphoneDeviceId: "mic-1",
      microphoneOk: true,
    });
  });

  it("goes ahead with the sound when no voice was heard, and flags the microphone", () => {
    let s = run(scanned(), { type: "CAMERA_PASSED", deviceId: "cam-1", gestureAvailable: false }, { type: "MIC_QUIET" });
    expect(s.speaker.status).toBe("asking");
    s = reduce(s, { type: "HEARD" });
    expect(resultOf(s)).toMatchObject({ microphoneOk: false, microphoneDeviceId: null });
  });

  it("still accepts a voice heard after giving up waiting", () => {
    const s = run(scanned(), { type: "CAMERA_PASSED", deviceId: "cam-1", gestureAvailable: false }, { type: "MIC_QUIET" }, { type: "MIC_VOICE" });
    expect(s.mic.status).toBe("ok");
  });

  it("reports no microphone check when there is no microphone port", () => {
    const s = run(scanned(false), { type: "CAMERA_PASSED", deviceId: "cam-1", gestureAvailable: false });
    expect(s.speaker.status).toBe("asking");
    expect(resultOf(reduce(s, { type: "HEARD" })).microphoneOk).toBeNull();
  });

  it("flags a missing microphone without waiting for it", () => {
    const s = run(startState(true), { type: "MIC_SCANNED", mics: [] }, { type: "SPEAKER_SCANNED", outputs: [out(1)] }, { type: "CAMERA_PASSED", deviceId: "x", gestureAvailable: false });
    expect(s.mic.status).toBe("none");
    expect(s.speaker.status).toBe("asking");
  });

  it("does not finish before the sound has played, while the camera is checking or after it failed", () => {
    let s = scanned();
    expect(blocker(s)).toBe("camera-checking");
    expect(reduce(s, { type: "HEARD" }).finished).toBe(false);
    s = reduce(s, { type: "CAMERA_FAILED", reason: "no-person" });
    expect(s.camera).toMatchObject({ status: "failed", reason: "no-person", attempts: 1 });
    expect(s.mic.status).toBe("listening");
    s = reduce(s, { type: "MIC_VOICE" });
    expect(blocker(s)).toBe("camera-failed");
    expect(reduce(s, { type: "HEARD" }).finished).toBe(false);
    s = reduce(s, { type: "SKIP_CAMERA" });
    expect(blocker(s)).toBeNull();
    expect(resultOf(reduce(s, { type: "HEARD" }))).toMatchObject({ cameraDeviceId: null, cameraProblem: "no-person", gestureAvailable: false });
  });

  it("offers no way on without a camera when the exam requires one", () => {
    let s = run(scanned(), { type: "CAMERA_RULE", rule: "required" }, { type: "CAMERA_FAILED", reason: "no-camera" }, { type: "MIC_VOICE" });
    expect(reduce(s, { type: "SKIP_CAMERA" })).toBe(s);
    expect(blocker(s)).toBe("camera-failed");
    // Once the rule allows it (the policy was read), the camera can be skipped.
    s = run(s, { type: "CAMERA_RULE", rule: "flag" }, { type: "SKIP_CAMERA" });
    expect(s.camera.status).toBe("skipped");
    // A rule that no longer allows it brings the problem back.
    s = reduce(s, { type: "CAMERA_RULE", rule: "required" });
    expect(s.camera).toMatchObject({ status: "failed", reason: "no-camera", rule: "required" });
    expect(blocker(s)).toBe("camera-failed");
  });

  it("checks a newly chosen camera and retries from the system default", () => {
    let s = run(scanned(), { type: "CAMERA_FAILED", reason: "no-image" }, { type: "SELECT_CAMERA", index: 1 });
    expect(s.camera).toMatchObject({ status: "checking", index: 1, reason: null });
    s = run(s, { type: "CAMERA_FAILED", reason: "no-image" }, { type: "RETRY_CAMERA" });
    expect(s.camera).toMatchObject({ status: "checking", index: 0, attempts: 2 });
  });

  it("moves to the next output when the sound was not heard, remembering the outputs tried", () => {
    let s = run(scanned(), { type: "CAMERA_PASSED", deviceId: "cam-1", gestureAvailable: false }, { type: "MIC_VOICE" });
    s = reduce(s, { type: "NOT_HEARD" });
    expect(s.speaker).toMatchObject({ index: 1, tried: ["out-1"] });
    s = run(s, { type: "NOT_HEARD" }, { type: "NOT_HEARD" });
    expect(s.speaker).toMatchObject({ index: 1, tried: ["out-1", "out-2"] });
    expect(resultOf(reduce(s, { type: "HEARD" })).audioOutputDeviceId).toBe("out-2");
  });

  it("cannot finish without an audio output", () => {
    const s = run(startState(false), { type: "SPEAKER_SCANNED", outputs: [] }, { type: "CAMERA_PASSED", deviceId: "x", gestureAvailable: false });
    expect(s.speaker.status).toBe("none");
    expect(blocker(s)).toBe("no-output");
  });

  it("plays the sound on request without waiting for the microphone, which keeps listening", () => {
    let s = run(scanned(), { type: "SPEAKER_PLAYED" });
    expect(s.speaker.status).toBe("waiting");
    s = run(s, { type: "CAMERA_PASSED", deviceId: "cam-1", gestureAvailable: false }, { type: "SPEAKER_PLAYED" });
    expect(s.speaker.status).toBe("asking");
    expect(s.mic.status).toBe("listening");
    expect(resultOf(reduce(s, { type: "HEARD" })).microphoneOk).toBe(false);
  });

  it("listens again on a newly chosen microphone", () => {
    const s = run(scanned(), { type: "CAMERA_PASSED", deviceId: "cam-1", gestureAvailable: false }, { type: "MIC_QUIET" }, { type: "SELECT_MIC", index: 1 });
    expect(s.mic).toMatchObject({ status: "listening", index: 1 });
  });

  it("ignores everything once finished", () => {
    const done = run(scanned(), { type: "CAMERA_PASSED", deviceId: "cam-1", gestureAvailable: false }, { type: "MIC_VOICE" }, { type: "HEARD" });
    expect(reduce(done, { type: "SELECT_CAMERA", index: 1 })).toBe(done);
  });
});
