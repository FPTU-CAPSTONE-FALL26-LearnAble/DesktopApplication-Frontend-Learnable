import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useHeadingContext } from "@/lib/accessibility/useHeadingContext";
import { announce } from "@/shared/a11y/announcer";
import { createCameraPort } from "@/lib/media/cameraProbe";
import { createAudioPort } from "@/lib/media/audioOutputs";
import { createMicrophonePort } from "@/lib/media/microphone";
import { createDebugLogger } from "@/lib/debug";
import { useKeymap } from "@/lib/keymap/useKeymap";
import type { KeymapAction } from "@/lib/keymap/keymap";
import { blocker, reduce, resultOf } from "../machine/deviceCheckMachine";
import { describeChange, describeState } from "../machine/speech";
import { useCameraPreview } from "./useCameraPreview";
import {
  startState,
  type CameraErrorReason,
  type CameraRule,
  type DeviceCheckResult,
  type Event,
  type MachineState,
  type Ports,
} from "../machine/types";
import { deviceCheck } from "@/strings";
import type { GestureSetup } from "@shared/domain/gestures";

/** How long the microphone listens for a voice before the test sound goes ahead anyway. */
export const MIC_WAIT_MS = 8000;
/** Readings in a row above the voice level that count as speech (about a third of a second), not a click. */
const VOICED_READINGS = 3;
/** After the test sound starts, the microphone ignores what it hears for this long: the sound is not a voice. */
const TONE_GUARD_MS = 1500;
/** Spec §3: no answer for 15 s → the question is asked again. */
const QUESTION_REPEAT_MS = 15_000;

const log = createDebugLogger("device-check");

/** Gộp các port thật thành một `Ports`. */
function createRealPorts(): Ports {
  return { camera: createCameraPort(), audio: createAudioPort(), microphone: createMicrophonePort(), announce };
}

/**
 * FR-37 — the one-screen device check: the pure reducer, the device ports, the shared announcer and keymap.
 *
 * The camera is checked first; then the microphone listens while the student says their name; then the test sound
 * plays on the chosen output and one answer (Ctrl+Enter) finishes the check. Every device shows its own status the
 * whole time and can be changed in place. What is said is worked out by `describeChange` from each state and the last.
 *
 * `ports` can be injected for render tests (jsdom has no camera or speakers).
 */
export function useDeviceCheck(opts: {
  onDone: (result: DeviceCheckResult) => void;
  ports?: Ports;
  /** Said before the screen's own guidance, as one message: TD-04 uses it for MSG12 "You are checked in…". */
  introPrefix?: string;
  /**
   * The university's gesture settings, read at pre-flight. The camera check waits for them: disabled gestures are not
   * checked, and the camera result tells the student about built-in settings or ignored bindings.
   */
  gestures?: Promise<GestureSetup>;
  /**
   * Whether the student may continue without a working camera, from the exam's camera-unavailable policy. Defaults
   * to `optional`. TD-04 passes `required` until the policy is read, so a camera cannot be skipped too early.
   */
  cameraRule?: CameraRule;
}) {
  const ports = useMemo(() => opts.ports ?? createRealPorts(), [opts.ports]);
  const [state, setState] = useState<MachineState>(() => startState(Boolean(ports.microphone), opts.cameraRule));
  const stateRef = useRef(state);
  /** Microphone level (0–1) for the meter; null when not listening. */
  const [level, setLevel] = useState<number | null>(null);

  const onDoneRef = useRef(opts.onDone);
  onDoneRef.current = opts.onDone;
  useHeadingContext([opts.introPrefix, deviceCheck.intro].filter(Boolean).join(" "));

  const gesturesPromise = opts.gestures;
  const [gestures, setGestures] = useState<GestureSetup | undefined>();
  const gesturesRef = useRef<GestureSetup | undefined>(undefined);
  useEffect(() => {
    let current = true;
    void gesturesPromise?.then((setup) => {
      if (!current) return;
      gesturesRef.current = setup;
      setGestures(setup);
    });
    return () => { current = false; };
  }, [gesturesPromise]);

  const dispatch = useCallback((event: Event): MachineState => {
    const next = reduce(stateRef.current, event);
    if (next !== stateRef.current) log(event.type, next);
    stateRef.current = next;
    setState(next);
    return next;
  }, []);

  /* ── Camera ───────────────────────────────────────────────────────────────────────────────────────────────── */

  /** Each camera check; a newer one (a new choice, a retry) makes an older one drop its result. */
  const cameraRun = useRef(0);
  const probe = useCallback(async (deviceId: string) =>
    ports.camera.probe(deviceId, { gesture: gesturesPromise ? (await gesturesPromise).settings.enabled : true }),
  [ports, gesturesPromise]);

  /** Lists the cameras and tries each, the system default first; the first that passes is used (spec §4.3). */
  const scanCameras = useCallback(async () => {
    const run = ++cameraRun.current;
    const cameras = await ports.camera.list();
    if (run !== cameraRun.current) return;
    dispatch({ type: "CAMERA_SCANNED", cameras });
    let reason: CameraErrorReason = cameras.length ? "no-image" : "no-camera";
    for (const camera of cameras) {
      const result = await probe(camera.deviceId);
      if (run !== cameraRun.current) return;
      if (result.ok) {
        dispatch({ type: "CAMERA_PASSED", deviceId: camera.deviceId, gestureAvailable: result.gestureAvailable });
        return;
      }
      reason = result.reason;
    }
    dispatch({ type: "CAMERA_FAILED", reason });
  }, [ports, probe, dispatch]);

  /** Checks the camera the student chose. */
  const checkCamera = useCallback(async (deviceId: string) => {
    const run = ++cameraRun.current;
    const result = await probe(deviceId);
    if (run !== cameraRun.current) return;
    dispatch(result.ok
      ? { type: "CAMERA_PASSED", deviceId, gestureAvailable: result.gestureAvailable }
      : { type: "CAMERA_FAILED", reason: result.reason });
  }, [probe, dispatch]);

  const scanOutputs = useCallback(async () => {
    dispatch({ type: "SPEAKER_SCANNED", outputs: await ports.audio.list() });
  }, [ports, dispatch]);

  // Everything starts on its own: the camera check, and the lists of microphones and outputs.
  useEffect(() => {
    void scanCameras();
    void scanOutputs();
    const mic = ports.microphone;
    if (mic) void mic.list().then((mics) => dispatch({ type: "MIC_SCANNED", mics }), () => dispatch({ type: "MIC_SCANNED", mics: [] }));
    return () => {
      cameraRun.current++;
      ports.audio.stop();
      ports.microphone?.stop();
    };
  }, [ports, scanCameras, scanOutputs, dispatch]);

  /* ── Microphone ───────────────────────────────────────────────────────────────────────────────────────────── */

  /** Until when the microphone ignores what it hears, because the test sound is playing. */
  const toneUntil = useRef(0);
  const micActive = ["listening", "quiet", "ok"].includes(state.mic.status);
  const micDeviceId = micActive ? state.mic.devices[state.mic.index]?.deviceId : undefined;
  useEffect(() => {
    const mic = ports.microphone;
    if (!mic || micDeviceId === undefined) return;
    let stopped = false;
    let release: (() => void) | undefined;
    let voiced = 0;
    const quiet = setTimeout(() => dispatch({ type: "MIC_QUIET" }), MIC_WAIT_MS);
    mic.listen(micDeviceId, (value, loud) => {
      if (stopped) return;
      setLevel(value);
      voiced = loud && Date.now() >= toneUntil.current ? voiced + 1 : 0;
      if (voiced >= VOICED_READINGS) dispatch({ type: "MIC_VOICE" });
    }).then((stop) => {
      if (stopped) stop();
      else release = stop;
    }, (error) => {
      // The microphone could not be opened (permission, unplugged): treat it as not hearing anything.
      log("listen: error →", error);
      dispatch({ type: "MIC_QUIET" });
    });
    return () => {
      stopped = true;
      clearTimeout(quiet);
      release?.();
      setLevel(null);
    };
  }, [ports, micDeviceId, dispatch]);

  /* ── Speakers ─────────────────────────────────────────────────────────────────────────────────────────────── */

  const playTone = useCallback(() => {
    const { speaker } = stateRef.current;
    const output = speaker.devices[speaker.index];
    if (!output) return;
    toneUntil.current = Date.now() + TONE_GUARD_MS;
    void ports.audio.playTone(output.deviceId);
  }, [ports]);

  /* ── What is said, and the sound, on each change ──────────────────────────────────────────────────────────── */

  const introPrefixRef = useRef(opts.introPrefix);
  introPrefixRef.current = opts.introPrefix;
  const introAnnouncedRef = useRef(false);

  const previous = useRef(state);
  useEffect(() => {
    const prev = previous.current;
    previous.current = state;
    if (prev === state) return;
    const speech = describeChange(prev, state, gesturesRef.current);
    if (speech?.playSound) playTone();
    if (speech?.text) {
      const prefix = !introAnnouncedRef.current ? introPrefixRef.current : undefined;
      if (prefix) introAnnouncedRef.current = true;
      announce(prefix ? `${prefix} ${speech.text}` : speech.text, { assertive: speech.assertive });
    }
    if (state.finished && !prev.finished) onDoneRef.current(resultOf(state));
  }, [state, playTone]);

  // While waiting for the answer: no key for 15 s → the question is asked again (reset by every change).
  useEffect(() => {
    if (state.speaker.status !== "asking" || state.finished) return;
    const label = state.speaker.devices[state.speaker.index]?.label;
    const id = setTimeout(() => announce(deviceCheck.soundQuestion(label)), QUESTION_REPEAT_MS);
    return () => clearTimeout(id);
  }, [state]);

  // The camera that passed shows a live preview.
  const previewStream = useCameraPreview(ports, state.camera.status === "ok" ? state.camera.devices[state.camera.index]?.deviceId : undefined);

  /* ── Actions ──────────────────────────────────────────────────────────────────────────────────────────────── */

  const retryCamera = useCallback(() => {
    const before = stateRef.current;
    if (dispatch({ type: "RETRY_CAMERA" }) !== before) void scanCameras();
  }, [dispatch, scanCameras]);

  const skipCamera = useCallback(() => { dispatch({ type: "SKIP_CAMERA" }); }, [dispatch]);

  const cameraRule = opts.cameraRule ?? "optional";
  useEffect(() => {
    if (stateRef.current.camera.rule !== cameraRule) dispatch({ type: "CAMERA_RULE", rule: cameraRule });
  }, [cameraRule, dispatch]);

  /**
   * The one main action (Ctrl+Enter, the main button): whatever the check needs next. Retry a failed camera, look
   * for outputs again, play the sound now, or (once it played) answer "I hear it", which finishes the check.
   */
  const primary = useCallback(() => {
    // Finished but still here (handing the result on failed): hand it on again.
    if (stateRef.current.finished) return onDoneRef.current(resultOf(stateRef.current));
    switch (blocker(stateRef.current)) {
      case "camera-checking":
        return;
      case "camera-failed":
        return retryCamera();
      case "no-output":
        return void scanOutputs();
      case "sound-not-played":
        dispatch({ type: "SPEAKER_PLAYED" });
        return;
      default:
        dispatch({ type: "HEARD" });
    }
  }, [dispatch, retryCamera, scanOutputs]);

  const notHeard = useCallback(() => {
    if (stateRef.current.speaker.status === "asking") dispatch({ type: "NOT_HEARD" });
  }, [dispatch]);

  /** Plays the test sound again on the current output, asking the question again. */
  const replay = useCallback(() => {
    const { speaker } = stateRef.current;
    if (speaker.status !== "asking") return;
    announce(deviceCheck.soundQuestion(speaker.devices[speaker.index]?.label));
    playTone();
  }, [playTone]);

  /** Ctrl+5: where the check stands, device by device. */
  const repeat = useCallback(() => announce(describeState(stateRef.current, gesturesRef.current)), []);

  const selectCamera = useCallback((index: number) => {
    const next = dispatch({ type: "SELECT_CAMERA", index });
    const camera = next.camera.devices[index];
    if (camera && next.camera.status === "checking") void checkCamera(camera.deviceId);
  }, [dispatch, checkCamera]);

  const selectMic = useCallback((index: number) => { dispatch({ type: "SELECT_MIC", index }); }, [dispatch]);
  const selectOutput = useCallback((index: number) => { dispatch({ type: "SELECT_OUTPUT", index }); }, [dispatch]);

  const onAction = useCallback((action: KeymapAction) => {
    if (action.kind === "primary") primary();
    else if (action.kind === "repeat") repeat();
    else if (action.kind === "choice" && action.n === 2) notHeard();
    else if (action.kind === "choice" && action.n === 3) replay();
  }, [primary, repeat, notHeard, replay]);

  useKeymap(onAction);

  return {
    state,
    blocker: blocker(state),
    gestures,
    level,
    previewStream,
    primary,
    notHeard,
    replay,
    repeat,
    skipCamera,
    selectCamera,
    selectMic,
    selectOutput,
  };
}

export type DeviceCheckApi = ReturnType<typeof useDeviceCheck>;
