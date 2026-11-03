import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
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
}) {
  const [state, setState] = useState<MachineState>(initialState);
  const [countdown, setCountdown] = useState(DONE_COUNTDOWN_S);
  const stateRef = useRef(state);

  const onDoneRef = useRef(opts.onDone);
  onDoneRef.current = opts.onDone;
  const introPrefixRef = useRef(opts.introPrefix);
  const introId = useId();

  useEffect(() => {
    const heading = document.querySelector<HTMLElement>("main h1");
    if (!heading) return;
    const description = document.createElement("span");
    description.hidden = true;
    description.id = introId;
    description.textContent = [introPrefixRef.current, deviceCheck.intro].filter(Boolean).join(" ");
    heading.after(description);
    heading.setAttribute("aria-describedby", introId);
    heading.setAttribute("tabindex", "-1");
    heading.focus();
    return () => { description.remove(); heading.removeAttribute("aria-describedby"); };
  }, [introId]);

  const ports = useMemo(() => opts.ports ?? createRealPorts(), [opts.ports]);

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
        },
      }),
    [ports, dispatch],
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
        announce(context.result.gestureAvailable ? deviceCheck.cameraOk : `${deviceCheck.cameraOk} ${deviceCheck.handNotDetected}`);
        break;
      case "cameraError":
        if (context.errorReason)
          announce(
            deviceCheck.cameraError(context.errorReason as CameraErrorReason),
            { assertive: true },
          );
        break;
      case "audio":
        announce(deviceCheck.audioQuestion);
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
        announce(deviceCheck.done);
        break;
    }
  }, [state.phase]);

  // done → đếm ngược 5s rồi điều hướng (spec §3). Ctrl+Enter đi ngay.
  useEffect(() => {
    if (state.phase !== "done") {
      setCountdown(DONE_COUNTDOWN_S);
      return;
    }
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
  }, [state.phase]);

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
    const id = setTimeout(() => announce(deviceCheck.audioQuestion), AUDIO_REPEAT_MS);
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
        announce(context.result.gestureAvailable ? deviceCheck.cameraOk : `${deviceCheck.cameraOk} ${deviceCheck.handNotDetected}`);
        break;
      case "cameraError":
        if (context.errorReason)
          announce(deviceCheck.cameraError(context.errorReason as CameraErrorReason));
        break;
      case "audio":
        announce(deviceCheck.audioQuestion);
        void controller.playCurrentOutput();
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
        announce(deviceCheck.done);
        break;
    }
  }, [controller]);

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
    [primary, repeat, heard, notHeard, prevDevice, nextDevice],
  );

  useKeymap(onAction);

  return {
    phase: state.phase,
    context: state.context,
    countdown,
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
