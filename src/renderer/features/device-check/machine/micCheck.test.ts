import { describe, expect, it, vi } from "vitest";
import { createController, type ControllerCopy } from "./controller";
import { reduce } from "./deviceCheckMachine";
import { MAX_SILENT_RECORDINGS, startState, type DeviceInfo, type Event, type MachineState, type Ports } from "./types";

const run = (start: MachineState, events: Event[]) => events.reduce(reduce, start);
const mic = (id: string): DeviceInfo => ({ deviceId: id, label: `mic ${id}` });
const out = (id: string): DeviceInfo => ({ deviceId: id, label: `out ${id}` });

/** Camera passed with a microphone check: the speaker test opens on "get ready". */
function atPrepare(mics = [mic("m1"), mic("m2")], outputs = [out("o1"), out("o2")]): MachineState {
  return run(startState(true), [
    { type: "CONFIRM" },
    { type: "CAMERA_PASSED", deviceId: "c1", gestureAvailable: true },
    { type: "CONFIRM" },
    { type: "MIC_SCANNED", mics, outputs },
  ]);
}

describe("microphone check (reducer)", () => {
  it("goes from the camera to the speaker test's get-ready step, and records only on Ctrl+Enter", () => {
    const prepare = atPrepare();
    expect(prepare.phase).toBe("micPrepare");
    expect(reduce(prepare, { type: "RECORDED", voiced: true })).toBe(prepare);
    expect(reduce(prepare, { type: "CONFIRM" }).phase).toBe("recording");
  });

  it("without a microphone check keeps the old path straight to the tone", () => {
    const s = run(startState(false), [
      { type: "CONFIRM" },
      { type: "CAMERA_PASSED", deviceId: "c1", gestureAvailable: true },
      { type: "CONFIRM" },
    ]);
    expect(s.phase).toBe("audio");
  });

  it("a voiced recording plays back, and hearing it finishes with the microphone working", () => {
    const done = run(atPrepare(), [{ type: "CONFIRM" }, { type: "RECORDED", voiced: true }, { type: "HEARD" }]);
    expect(done.phase).toBe("done");
    expect(done.context.result).toMatchObject({ microphoneOk: true, microphoneDeviceId: "m1", audioOutputDeviceId: "o1" });
  });

  it("a silent recording asks again, then the second one moves to the tone by itself", () => {
    const once = run(atPrepare(), [{ type: "CONFIRM" }, { type: "RECORDED", voiced: false }]);
    expect(once.phase).toBe("noVoice");
    const twice = run(once, [{ type: "CONFIRM" }, { type: "RECORDED", voiced: false }]);
    expect(MAX_SILENT_RECORDINGS).toBe(2);
    expect(twice.phase).toBe("audio");
    expect(twice.context.micFailed).toBe(true);
  });

  it("the tone after a failed microphone finishes with the microphone flagged", () => {
    const done = run(atPrepare(), [
      { type: "CONFIRM" },
      { type: "RECORDED", voiced: false },
      { type: "TONE_ONLY" },
      { type: "AUDIO_SCANNED", outputs: [out("o1")] },
      { type: "HEARD" },
    ]);
    expect(done.phase).toBe("done");
    expect(done.context.result).toMatchObject({ microphoneOk: false, microphoneDeviceId: null, audioOutputDeviceId: "o1" });
  });

  it("not hearing the playback tests the speakers with the tone", () => {
    const tone = run(atPrepare(), [{ type: "CONFIRM" }, { type: "RECORDED", voiced: true }, { type: "NOT_HEARD" }]);
    expect(tone.phase).toBe("audio");
    expect(tone.context.micFailed).toBe(true);
  });

  it("changes microphone before recording and output during playback, staying on the step", () => {
    const prepare = reduce(atPrepare(), { type: "SWITCH_NEXT" });
    expect(prepare.phase).toBe("micPrepare");
    expect(prepare.context.micIndex).toBe(1);
    const playback = run(prepare, [{ type: "CONFIRM" }, { type: "RECORDED", voiced: true }, { type: "SWITCH_NEXT" }]);
    expect(playback.phase).toBe("playback");
    expect(playback.context.outputIndex).toBe(1);
  });

  it("no microphone at all goes to the tone, flagged", () => {
    const s = run(startState(true), [
      { type: "CONFIRM" },
      { type: "CAMERA_PASSED", deviceId: "c1", gestureAvailable: true },
      { type: "CONFIRM" },
      { type: "MIC_NONE" },
    ]);
    expect(s.phase).toBe("audio");
    expect(s.context.micFailed).toBe(true);
  });

  it("testing again after no sound starts the whole speaker test again", () => {
    const failed = run(atPrepare([mic("m1")], [out("o1")]), [
      { type: "CONFIRM" },
      { type: "RECORDED", voiced: true },
      { type: "NOT_HEARD" },
      { type: "AUDIO_SCANNED", outputs: [out("o1")] },
      { type: "NOT_HEARD" },
    ]);
    expect(failed.phase).toBe("audioError");
    const again = reduce(failed, { type: "CONFIRM" });
    expect(again.phase).toBe("micPrepare");
    expect(again.context).toMatchObject({ micFailed: false, micAttempts: 0, outputsTried: [] });
  });
});

const copy: ControllerCopy = {
  checkingCamera: "checking",
  deviceSwitch: (label, index, total) => `${label} ${index}/${total}`,
  outputPlaying: (label) => `tone on ${label}?`,
  playbackPlaying: (label) => `recording on ${label}?`,
  toneFallback: "mic failed.",
};

function harness(opts: { mics?: DeviceInfo[]; outputs?: DeviceInfo[]; voiced?: boolean }) {
  let state = startState(true);
  const said: string[] = [];
  const tones: string[] = [];
  const clips: string[] = [];
  const ports: Ports = {
    camera: { list: async () => [], probe: async () => ({ ok: true, gestureAvailable: true }) },
    audio: {
      list: async () => opts.outputs ?? [out("o1")],
      playTone: async (id) => { tones.push(id); },
      playClip: async (clip, id) => { clips.push(`${clip}@${id}`); },
      stop: () => {},
    },
    microphone: {
      list: async () => opts.mics ?? [mic("m1")],
      record: async () => ({ clipUrl: "blob:clip", voiced: opts.voiced ?? true }),
      stop: () => {},
    },
    announce: (message) => said.push(message),
  };
  const controller = createController({ ports, copy, dispatch: (event) => { state = reduce(state, event); }, getState: () => state });
  const to = (phase: MachineState["phase"]) => { state = { ...state, phase }; };
  return { controller, said, tones, clips, get state() { return state; }, set: (s: MachineState) => { state = s; }, to };
}

describe("microphone check (controller)", () => {
  it("lists microphones and outputs; no microphone falls back to the tone and says why", async () => {
    const h = harness({ mics: [] });
    h.to("micPrepare");
    await h.controller.startMic();
    expect(h.state.phase).toBe("audio");
    expect(h.said.at(-1)).toBe("mic failed. tone on out o1?");
    expect(h.tones).toEqual(["o1"]);
  });

  it("records between two beeps, then plays the recording back and asks", async () => {
    vi.useFakeTimers();
    try {
      const h = harness({});
      h.to("micPrepare");
      await h.controller.startMic();
      h.set(reduce(h.state, { type: "CONFIRM" }));
      const recording = h.controller.record();
      await vi.runAllTimersAsync();
      await recording;
      expect(h.tones).toEqual(["o1", "o1"]);
      expect(h.state.phase).toBe("playback");
      expect(h.clips).toEqual(["blob:clip@o1"]);
      expect(h.said.at(-1)).toBe("recording on out o1?");
    } finally {
      vi.useRealTimers();
    }
  });

  it("drops a recording that was stopped (leaving the step, or a second run)", async () => {
    vi.useFakeTimers();
    try {
      const h = harness({});
      h.to("micPrepare");
      await h.controller.startMic();
      h.set(reduce(h.state, { type: "CONFIRM" }));
      const recording = h.controller.record();
      h.controller.stopRecording();
      await vi.runAllTimersAsync();
      await recording;
      expect(h.state.phase).toBe("recording");
      expect(h.clips).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });
});
