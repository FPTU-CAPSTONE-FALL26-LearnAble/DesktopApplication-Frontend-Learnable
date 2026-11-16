import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useHeadingContext } from "@/lib/accessibility/useHeadingContext";
import { announce } from "@/shared/a11y/announcer";
import { createCameraPort } from "@/lib/media/cameraProbe";
import { createAudioPort } from "@/lib/media/audioOutputs";
import { createDebugLogger } from "@/lib/debug";
import { useKeymap } from "@/lib/keymap/useKeymap";
import type { KeymapAction } from "@/lib/keymap/keymap";
import { createController } from "../machine/controller";
import { reduce } from "../machine/deviceCheckMachine";
import {
  initialState,
  type AudioErrorReason,
  type CameraErrorReason,
  type DeviceCheckResult,
  type Event,
  type MachineState,
  type Ports,
} from "../machine/types";
import { deviceCheck } from "../strings";
import type { GestureSetup } from "@shared/domain/gestures";

const DONE_COUNTDOWN_S = 5; // spec §3: done → đếm ngược 5s rồi sang SCR-22
const AUDIO_REPEAT_MS = 15_000; // spec §3: audio không bấm phím 15s → đọc lại câu hỏi

const log = createDebugLogger("device-check");

/** Gộp các port thật thành một `Ports` cho controller. */
function createRealPorts(): Ports {
  return { camera: createCameraPort(), audio: createAudioPort(), announce };
}

/**
 * FR-37 — nối reducer thuần + controller + port thật + aria-live + keymap dùng
 * chung thành một hook cho `DeviceCheckRoute`. Lời đọc theo phase phát ở đây
 * (aria-live), KHÔNG hiện thành bảng "đang đọc" trên màn (spec §7).
 *
 * `ports` có thể inject để test render (jsdom không có camera/loa thật).
 */
export function useDeviceCheck(opts: {
  onDone: (result: DeviceCheckResult) => void;
  ports?: Ports;
  /**
   * Câu đọc ngay trước lời dẫn intro, gộp làm MỘT thông báo (announce() ghi đè):
   * TD-04 dùng để đọc MSG12 "You are checked in…" khi vừa được điểm danh.
   */
  introPrefix?: string;
  /**
   * The university's gesture settings, read at pre-flight. The camera check waits for them: disabled gestures are not
   * checked, and the camera result tells the student about built-in settings or ignored bindings. Without it the check
   * behaves as before (gestures checked, nothing to report).
   */
  gestures?: Promise<GestureSetup>;
}) {
  const [state, setState] = useState<MachineState>(initialState);
  const [countdown, setCountdown] = useState(DONE_COUNTDOWN_S);
  /** Ctrl+3 on the ready step: the student stays until they press Continue (WCAG 2.2.1). */
  const [timerStopped, setTimerStopped] = useState(false);
  const stateRef = useRef(state);

  const onDoneRef = useRef(opts.onDone);
  onDoneRef.current = opts.onDone;
  useHeadingContext([opts.introPrefix, deviceCheck.intro].filter(Boolean).join(" "));

  const ports = useMemo(() => opts.ports ?? createRealPorts(), [opts.ports]);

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
    const prev = stateRef.current;
    const next = reduce(prev, event);
    log(`${prev.phase} --${event.type}--> ${next.phase}`);
    stateRef.current = next;
    setState(next);
    return next;
  }, []);

  const controller = useMemo(
    () =>
      createController({
        ports,
        dispatch,
        getState: () => stateRef.current,
        copy: {
          checkingCamera: deviceCheck.checkingCamera,
          deviceSwitch: deviceCheck.deviceSwitch,
          outputPlaying: (label) => deviceCheck.audioQuestion(label),
        },
        gestureInput: gesturesPromise && (async () => (await gesturesPromise).settings.enabled),
      }),
    [ports, dispatch, gesturesPromise],
  );

  // Đọc lời dẫn khi vào mỗi màn (spec §8). Màn `camera` do controller đọc
  // ("đang kiểm tra…") nên bỏ qua ở đây.
  useEffect(() => {
    const { phase, context } = stateRef.current;
    switch (phase) {
      case "intro":
        // Entry context is described by the focused heading above.
        break;
      case "cameraOk":
        announce(deviceCheck.cameraResult(context.result.gestureAvailable, gesturesRef.current));
        break;
      case "cameraError":
        if (context.errorReason)
          announce(
            deviceCheck.cameraError(context.errorReason as CameraErrorReason),
            { assertive: true },
          );
        break;
      case "audio":
        // Asked by the controller when the test sound starts, naming the output (outputPlaying).
        break;
      case "audioError":
        if (context.errorReason)
          announce(
            deviceCheck.audioError(
              context.errorReason as AudioErrorReason,
              context.outputsTried.length,
              context.outputs.length,
            ),
            { assertive: true },
          );
        break;
      case "done":
        announce(deviceCheck.done(DONE_COUNTDOWN_S));
        break;
    }
  }, [state.phase]);

  // done → đếm ngược 5s rồi điều hướng (spec §3). Ctrl+Enter đi ngay; Ctrl+3 dừng hẳn.
  useEffect(() => {
    if (state.phase !== "done") {
      setCountdown(DONE_COUNTDOWN_S);
      setTimerStopped(false);
      return;
    }
    if (timerStopped) return;
    setCountdown(DONE_COUNTDOWN_S);
    const id = setInterval(() => {
      setCountdown((value) => {
        if (value <= 1) {
          clearInterval(id);
          log("countdown hết → điều hướng SCR-22", stateRef.current.context.result);
          onDoneRef.current(stateRef.current.context.result);
          return 0;
        }
        return value - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [state.phase, timerStopped]);

  // cameraOk: mở hình trực tiếp của camera đã đạt; rời màn / unmount → dừng mọi
  // track để không giữ camera sang màn sau. Cờ `cancelled` chặn stream về muộn.
  const [previewStream, setPreviewStream] = useState<MediaStream | null>(null);
  const previewDeviceId =
    state.phase === "cameraOk" ? state.context.result.cameraDeviceId : null;
  useEffect(() => {
    const open = ports.camera.openPreview;
    if (!previewDeviceId || !open) return;
    let cancelled = false;
    let stream: MediaStream | null = null;
    open(previewDeviceId)
      .then((s) => {
        if (cancelled) {
          s.getTracks().forEach((track) => track.stop());
          return;
        }
        stream = s;
        setPreviewStream(s);
      })
      .catch((error) => log("preview: không mở được →", error));
    return () => {
      cancelled = true;
      stream?.getTracks().forEach((track) => track.stop());
      setPreviewStream(null);
    };
  }, [ports, previewDeviceId]);

  // audio: 15s không thao tác → đọc lại câu hỏi (reset mỗi khi state đổi).
  useEffect(() => {
    if (state.phase !== "audio") return;
    const output = state.context.outputs[state.context.outputIndex]?.label;
    const id = setTimeout(() => announce(deviceCheck.audioQuestion(output)), AUDIO_REPEAT_MS);
    return () => clearTimeout(id);
  }, [state]);

  const primary = useCallback(() => {
    const from = stateRef.current.phase;
    const next = dispatch({ type: "CONFIRM" });
    if (from === "intro" || from === "cameraError") void controller.startCamera();
    else if (from === "cameraOk" || from === "audioError")
      void controller.startAudio();
    else if (from === "done") {
      log("Ctrl+Enter ở done → điều hướng SCR-22", next.context.result);
      onDoneRef.current(next.context.result);
    }
  }, [controller, dispatch]);

  const repeat = useCallback(() => {
    const { phase, context } = stateRef.current;
    // Đọc lại đúng lời của màn hiện tại; màn audio phát lại âm thử.
    switch (phase) {
      case "intro":
        announce(deviceCheck.intro);
        break;
      case "cameraOk":
        announce(deviceCheck.cameraResult(context.result.gestureAvailable, gesturesRef.current));
        break;
      case "cameraError":
        if (context.errorReason)
          announce(deviceCheck.cameraError(context.errorReason as CameraErrorReason));
        break;
      case "audio":
        // Ctrl+5 only repeats the question; Ctrl+3 plays the sound again (replay).
        announce(deviceCheck.audioQuestion(context.outputs[context.outputIndex]?.label));
        break;
      case "audioError":
        if (context.errorReason)
          announce(
            deviceCheck.audioError(
              context.errorReason as AudioErrorReason,
              context.outputsTried.length,
              context.outputs.length,
            ),
          );
        break;
      case "done":
        announce(timerStoppedRef.current ? deviceCheck.timerStopped : deviceCheck.done(countdownRef.current));
        break;
    }
  }, [controller]);

  /** Speaker step: play the test sound again on the current output (asks the question again too). */
  const replay = useCallback(() => {
    if (stateRef.current.phase === "audio") void controller.playCurrentOutput();
  }, [controller]);

  const timerStoppedRef = useRef(timerStopped);
  timerStoppedRef.current = timerStopped;
  const countdownRef = useRef(countdown);
  countdownRef.current = countdown;

  const stopTimer = useCallback(() => {
    if (stateRef.current.phase !== "done" || timerStoppedRef.current) return;
    setTimerStopped(true);
    announce(deviceCheck.timerStopped);
  }, []);

  const skipCamera = useCallback(() => {
    if (stateRef.current.phase !== "cameraError") return;
    dispatch({ type: "SKIP_CAMERA" });
    announce(deviceCheck.cameraSkipped, { assertive: true });
    void controller.startAudio();
  }, [controller, dispatch]);

  const heard = useCallback(() => {
    if (stateRef.current.phase === "audio") dispatch({ type: "HEARD" });
  }, [dispatch]);

  const notHeard = useCallback(() => {
    if (stateRef.current.phase !== "audio") return;
    const next = dispatch({ type: "NOT_HEARD" });
    if (next.phase === "audio") void controller.playCurrentOutput();
  }, [controller, dispatch]);

  const prevDevice = useCallback(() => {
    const next = dispatch({ type: "SWITCH_PREV" });
    if (next.phase === "camera") void controller.switchCamera();
    else if (next.phase === "audio") void controller.playCurrentOutput();
  }, [controller, dispatch]);

  const nextDevice = useCallback(() => {
    const next = dispatch({ type: "SWITCH_NEXT" });
    if (next.phase === "camera") void controller.switchCamera();
    else if (next.phase === "audio") void controller.playCurrentOutput();
  }, [controller, dispatch]);

  /** Ctrl+4 / "Change camera" / "Change output": only while a device is being checked. */
  const changeDevice = useCallback(() => {
    const { phase } = stateRef.current;
    if (phase === "camera" || phase === "cameraOk" || phase === "audio") nextDevice();
  }, [nextDevice]);

  const selectCamera = useCallback(
    (index: number) => {
      const next = dispatch({ type: "SELECT_CAMERA", index });
      if (next.phase === "camera") void controller.switchCamera();
    },
    [controller, dispatch],
  );

  const selectOutput = useCallback(
    (index: number) => {
      const next = dispatch({ type: "SELECT_OUTPUT", index });
      if (next.phase === "audio") void controller.playCurrentOutput();
    },
    [controller, dispatch],
  );

  const onAction = useCallback(
    (action: KeymapAction) => {
      switch (action.kind) {
        case "primary":
          primary();
          break;
        case "repeat":
          repeat();
          break;
        case "choice":
          if (action.n === 1) heard();
          else if (action.n === 2) notHeard();
          else if (action.n === 3) {
            // Ctrl+3: play the sound again on the speaker step, stop the countdown on the ready step.
            if (stateRef.current.phase === "audio") replay();
            else stopTimer();
          }
          else changeDevice(); // Ctrl+4: next camera / next output
          break;
        case "prev":
          prevDevice();
          break;
        case "next":
          nextDevice();
          break;
        case "submitExam":
          break; // không dùng ở device check
      }
    },
    [primary, repeat, heard, notHeard, prevDevice, nextDevice, stopTimer, changeDevice, replay],
  );

  useKeymap(onAction);

  return {
    phase: state.phase,
    context: state.context,
    gestures,
    countdown,
    timerStopped,
    stopTimer,
    changeDevice,
    replay,
    previewStream,
    primary,
    repeat,
    skipCamera,
    heard,
    notHeard,
    prevDevice,
    nextDevice,
    selectCamera,
    selectOutput,
  };
}
