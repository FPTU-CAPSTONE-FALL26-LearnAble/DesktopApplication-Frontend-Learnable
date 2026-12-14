import { useCallback, useEffect, useRef, useState } from "react";
import { announce } from "@/shared/a11y/announcer";
import { cues } from "@/lib/audio/cues";
import { holdCamera } from "@/lib/media/cameraUse";
import { deviceCheck, strings } from "@/strings";
import { startGestureRecognition, type GestureAction, type GestureController, type GestureFrame } from "@/lib/gesture/recognizer";
import { SUBMIT_HOLD_MS, type GestureSettings } from "@shared/domain/gestures";
import type { SubmitHoldEvent } from "@/lib/gesture/submitHold";
import type { GestureDebug, InputMode } from "./model";

/**
 * FR-05 / FR-30 / RULE-02: cử chỉ là chế độ nhập BỔ SUNG — bàn phím luôn hoạt
 * động song song. Bật thất bại (không camera, không model) → nói rõ và ở lại
 * bàn phím, không bao giờ chặn thi.
 */
export function useGestureInput(opts: {
  onAction: (action: GestureAction) => void;
  /**
   * BR-19: called when a closed fist has been held for five seconds. Undefined while the student may not submit; a hold
   * then plays no tone and does nothing.
   */
  onSubmitHold?: () => void;
  /** The university's gesture settings, or the built-in ones. When disabled, gesture input never starts. */
  settings: GestureSettings;
  /** Camera đã đạt ở TD-04 — mở đúng thiết bị đó; null = mặc định của OS. */
  cameraDeviceId?: string | null;
  /** true → tự bật một lần khi sẵn sàng (TD-04 báo cử chỉ dùng được). */
  autoStart?: boolean;
  /** Development preview: record each frame and action in `debug`. */
  debug?: boolean;
}) {
  const [mode, setMode] = useState<InputMode>("keyboard");
  const [starting, setStarting] = useState(false);
  const [fallbackNotice, setFallbackNotice] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const controllerRef = useRef<GestureController | null>(null);
  const releaseCameraRef = useRef<(() => void) | null>(null);
  const generationRef = useRef(0);
  const startingRef = useRef(false);
  const mountedRef = useRef(true);
  const autoStarted = useRef(false);
  const onActionRef = useRef(opts.onAction);
  onActionRef.current = opts.onAction;
  const onSubmitHoldRef = useRef(opts.onSubmitHold);
  onSubmitHoldRef.current = opts.onSubmitHold;
  /** Cuts the rising tone of a hold in progress short; null when no hold is sounding. */
  const holdToneRef = useRef<(() => void) | null>(null);
  const debugRef = useRef<GestureDebug>({ frame: null, frames: 0, lastAction: null });
  const debug = opts.debug === true;

  /** `announceOff`: the student turned gestures off, so say the keyboard is back. Never on unmount. */
  const stop = useCallback((announceOff = false): void => {
    generationRef.current += 1;
    startingRef.current = false;
    const wasOn = controllerRef.current !== null;
    controllerRef.current?.stop();
    controllerRef.current = null;
    holdToneRef.current?.();
    holdToneRef.current = null;
    debugRef.current = { frame: null, frames: 0, lastAction: null };
    if (mountedRef.current) {
      setMode("keyboard");
      setStarting(false);
      if (announceOff) setFallbackNotice(null);
    }
    // Main records camera on/off in its private local audit only; nothing leaves this computer (ADR 0011). Only a
    // camera that was reported on is reported off, and only once no other holder (recording) still uses it.
    releaseCameraRef.current?.();
    releaseCameraRef.current = null;
    if (wasOn && announceOff) announce(`${strings.exam.gesture.cameraOff}. ${strings.exam.gesture.modeLabel}: ${strings.exam.gesture.keyboard}`);
  }, []);

  const start = useCallback(async (): Promise<void> => {
    if (!opts.settings.enabled || !videoRef.current || startingRef.current || controllerRef.current) return;
    const generation = ++generationRef.current;
    startingRef.current = true;
    setStarting(true);
    setFallbackNotice(null);
    // Loading the hand model can take a few seconds; the warning below says when it failed.
    const loaded = cues.startLoading();
    try {
      const controller = await startGestureRecognition({
        video: videoRef.current,
        deviceId: opts.cameraDeviceId ?? undefined,
        settings: opts.settings,
        // Gesture use is never logged or sent anywhere; the ref only feeds the local camera preview.
        onAction: (action, gestureCode) => {
          if (!mountedRef.current || generation !== generationRef.current) return;
          debugRef.current.lastAction = { action, gesture: gestureCode, at: performance.now() };
          cues.play("gesture");
          onActionRef.current(action);
        },
        // The rising tone tells the student the hold is counting; letting go early cuts it and nothing happens.
        onSubmitHold: (event: SubmitHoldEvent) => {
          if (!mountedRef.current || generation !== generationRef.current) return;
          if (event === "start") {
            holdToneRef.current?.();
            holdToneRef.current = onSubmitHoldRef.current ? cues.startHold(SUBMIT_HOLD_MS) : null;
            return;
          }
          const sounding = holdToneRef.current !== null;
          holdToneRef.current?.();
          holdToneRef.current = null;
          // Only a hold that began while submitting was allowed counts, so the student always heard it count.
          if (event === "complete" && sounding) onSubmitHoldRef.current?.();
        },
        onHandLost: () => {
          if (!mountedRef.current || generation !== generationRef.current) return;
          stop(false);
          setFallbackNotice(deviceCheck.handNotDetected);
          announce(deviceCheck.handNotDetected, { assertive: true });
          cues.play("warning");
        },
        onFrame: (frame: GestureFrame) => {
          debugRef.current.frame = frame;
          debugRef.current.frames += 1;
        },
      });
      if (!mountedRef.current || generation !== generationRef.current) { loaded("silent"); controller.stop(); return; }
      loaded("ready");
      controllerRef.current = controller;
      setMode("gesture");
      releaseCameraRef.current?.();
      releaseCameraRef.current = holdCamera();
      announce(`${strings.exam.gesture.cameraOn}. ${strings.exam.gesture.modeLabel}: ${strings.exam.gesture.gesture}`);
    } catch {
      loaded("silent");
      if (!mountedRef.current || generation !== generationRef.current) return;
      // Không camera / tải model thất bại — nói thẳng, ở lại bàn phím (RULE-02).
      setFallbackNotice(strings.exam.gesture.notAvailable);
      announce(strings.exam.gesture.notAvailable, { assertive: true });
      cues.play("warning");
      setMode("keyboard");
    } finally {
      if (generation === generationRef.current) {
        startingRef.current = false;
        if (mountedRef.current) setStarting(false);
      }
    }
  }, [opts.cameraDeviceId, opts.settings, debug, stop]);

  const toggle = useCallback((): void => {
    if (mode === "gesture") stop(true);
    else void start();
  }, [mode, start, stop]);

  const dismissFallbackNotice = useCallback((): void => {
    setFallbackNotice(null);
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; autoStarted.current = false; stop(false); };
  }, [stop]);

  // Tự bật đúng một lần; SV tắt đi thì không bật lại (RULE-02: cử chỉ là bổ sung).
  useEffect(() => {
    if (!opts.autoStart || autoStarted.current || !videoRef.current) return;
    autoStarted.current = true;
    void start();
  }, [opts.autoStart, start]);

  return { mode, starting, fallbackNotice, dismissFallbackNotice, toggle, videoRef, offered: opts.settings.enabled, status: debugRef, debug: debug ? debugRef : null };
}
