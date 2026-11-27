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
   * Said each time the test sound has played on an output: the question itself, naming the output. Without it the
   * device-switch line is said.
   */
  outputPlaying?(label: string, index: number, total: number): string;
  /** Said once the recording has played back: the speakers played it, and which keys answer. */
  playbackPlaying?(label: string): string;
  /** Said with the question when the microphone did not work: why the test sound was played instead. */
  toneFallback?: string;
}

/** How long the student speaks for. */
export const RECORD_MS = 5000;
/** Gap after the start beep, so the beep is not in the recording. */
const AFTER_BEEP_MS = 700;
/**
 * Before the first sound of a speaker step: focus has just moved to the step heading, so the screen reader is
 * reading it. Starting the sound at once would play it over that heading.
 */
export const SOUND_LEAD_IN_MS = 2000;

export interface Controller {
  /** Vào `camera`: quét nguồn, dò lần lượt tới khi 1 nguồn đạt (spec §4.3). */
  startCamera(): Promise<void>;
  /** Sau khi đổi nguồn (Ctrl+←/→): dò đúng camera đang chọn (spec §4.5). */
  switchCamera(): Promise<void>;
  /** Vào `audio`: liệt kê loa; không có → audioError; có → đọc + phát loa hiện tại. */
  startAudio(): Promise<void>;
  /**
   * Plays the test sound on the current output, then asks the question (after NOT_HEARD, a device change or
   * Ctrl+3). `leadIn`: the step has just opened, so wait for its heading to be read first.
   */
  playCurrentOutput(prefix?: string, leadIn?: boolean): Promise<void>;
  /** Into `micPrepare`: list microphones and outputs; no microphone → the tone. */
  startMic(): Promise<void>;
  /** Into `recording`: beep, record, beep, then play the recording back (or report silence). */
  record(onLevel?: (level: number) => void): Promise<void>;
  /** Plays the last recording again on the current output (Ctrl+3, or after changing output). */
  replayRecording(): Promise<void>;
  /** The tone after the microphone failed: says why, then plays it. */
  startTone(): Promise<void>;
  /** Drops the recording in progress, if any, and releases the microphone; sound keeps playing. */
  stopRecording(): void;
  /** Stops any recording or sound in progress (leaving the check). */
  stop(): void;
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

  async function startAudio(prefix?: string): Promise<void> {
    log("startAudio: liệt kê loa");
    const outputs = await ports.audio.list();
    dispatch({ type: "AUDIO_SCANNED", outputs });
    if (outputs.length === 0) {
      log("startAudio: không có loa → audioError");
      dispatch({ type: "AUDIO_NO_DEVICE" });
      return;
    }
    await playCurrentOutput(prefix, true);
  }

  /** Each sound played on a speaker step; a newer one (Ctrl+3, a device change) makes an older one stay silent. */
  let soundRun = 0;

  async function playCurrentOutput(prefix?: string, leadIn = false): Promise<void> {
    const { phase, context } = getState();
    const index = context.outputIndex;
    const output = context.outputs[index];
    if (!output) return;
    const run = ++soundRun;
    // Answered, moved on or played again meanwhile: the question would no longer fit.
    const current = () => run === soundRun && getState().phase === phase && getState().context.outputIndex === index;
    log("playCurrentOutput:", output.label, index + 1, "/", context.outputs.length);
    if (leadIn) await pause(SOUND_LEAD_IN_MS);
    if (!current()) return;
    await (ports.audio.playTestSound ?? ports.audio.playTone)(output.deviceId);
    if (!current()) return;
    // Asked after the sound, never over it.
    const say = copy.outputPlaying ?? copy.deviceSwitch;
    const question = say(output.label, index + 1, context.outputs.length);
    ports.announce(prefix ? `${prefix} ${question}` : question);
  }

  /** The last recording, kept here rather than in state: a blob: URL released when the next one replaces it. */
  let clip: string | null = null;
  const forgetClip = () => {
    if (clip) URL.revokeObjectURL?.(clip);
    clip = null;
  };

  async function startMic(): Promise<void> {
    const mic = ports.microphone;
    const [mics, outputs] = await Promise.all([mic ? mic.list() : Promise.resolve([]), ports.audio.list()]);
    log("startMic:", mics.length, "micro,", outputs.length, "loa");
    if (outputs.length === 0) {
      dispatch({ type: "MIC_NONE" });
      dispatch({ type: "AUDIO_SCANNED", outputs });
      dispatch({ type: "AUDIO_NO_DEVICE" });
      return;
    }
    if (mics.length === 0) {
      dispatch({ type: "MIC_NONE" });
      await startAudio(copy.toneFallback);
      return;
    }
    dispatch({ type: "MIC_SCANNED", mics, outputs });
  }

  const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

  /** Each recording run; a newer run (or stop()) makes an older one drop its result. */
  let recordRun = 0;

  async function record(onLevel?: (level: number) => void): Promise<void> {
    const run = ++recordRun;
    const current = () => run === recordRun && getState().phase === "recording";
    const { context } = getState();
    const mic = context.mics[context.micIndex];
    const output = context.outputs[context.outputIndex];
    if (!ports.microphone || !mic || !output) return;
    forgetClip();
    // The start beep, then a gap so the beep is not recorded.
    await ports.audio.playTone(output.deviceId);
    await pause(AFTER_BEEP_MS);
    if (!current()) return;
    let recording;
    try {
      recording = await ports.microphone.record(mic.deviceId, { ms: RECORD_MS, onLevel });
    } catch (error) {
      log("record: lỗi →", error);
      recording = { clipUrl: "", voiced: false };
    }
    if (!current()) {
      if (recording.clipUrl) URL.revokeObjectURL?.(recording.clipUrl);
      return;
    }
    // The end beep.
    await ports.audio.playTone(output.deviceId);
    clip = recording.clipUrl || null;
    log("record: voiced =", recording.voiced);
    dispatch({ type: "RECORDED", voiced: recording.voiced && Boolean(clip) });
    const next = getState().phase;
    if (next === "playback") {
      // Focus moves to the playback step's heading: let it be read before the recording plays.
      await pause(SOUND_LEAD_IN_MS);
      await replayRecording();
    } else if (next === "audio") {
      await startTone();
    }
  }

  async function replayRecording(): Promise<void> {
    const { phase, context } = getState();
    const output = context.outputs[context.outputIndex];
    if (phase !== "playback" || !output || !clip) return;
    const run = ++soundRun;
    if (ports.audio.playClip) await ports.audio.playClip(clip, output.deviceId);
    else await ports.audio.playTone(output.deviceId);
    // Asked once the recording has played, so it is not spoken over the student's own voice.
    if (run !== soundRun || getState().phase !== "playback") return;
    if (copy.playbackPlaying) ports.announce(copy.playbackPlaying(output.label));
  }

  async function startTone(): Promise<void> {
    forgetClip();
    await playCurrentOutput(copy.toneFallback, true);
  }

  function stopRecording(): void {
    recordRun += 1;
    ports.microphone?.stop();
  }

  function stop(): void {
    stopRecording();
    ports.audio.stop();
  }

  return { startCamera, switchCamera, startAudio, playCurrentOutput, startMic, record, replayRecording, startTone, stopRecording, stop };
}
