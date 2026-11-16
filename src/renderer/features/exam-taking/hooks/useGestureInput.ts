import { useCallback, useEffect, useRef, useState } from "react";
import { announce } from "@/shared/a11y/announcer";
import { vi } from "@/shared/strings/vi";
import { startGestureRecognition, type GestureAction, type GestureController, type GestureFrame } from "@/lib/gesture/recognizer";
import type { GestureSettings } from "@shared/domain/gestures";

export type InputMode = "keyboard" | "gesture";

/** What the development preview shows: the latest frame and the latest action. Written per frame, read on a timer. */
export interface GestureDebug {
  frame: GestureFrame | null;
  /** Frames recognised so far, for the frame rate. */
  frames: number;
  lastAction: { action: GestureAction; gesture: string; at: number } | null;
}

/**
 * FR-05 / FR-30 / RULE-02: cử chỉ là chế độ nhập BỔ SUNG — bàn phím luôn hoạt
 * động song song. Bật thất bại (không camera, không model) → nói rõ và ở lại
 * bàn phím, không bao giờ chặn thi.
 */
export function useGestureInput(opts: {
  onAction: (action: GestureAction) => void;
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
  const videoRef = useRef<HTMLVideoElement>(null);
  const controllerRef = useRef<GestureController | null>(null);
  const generationRef = useRef(0);
  const startingRef = useRef(false);
  const mountedRef = useRef(true);
  const autoStarted = useRef(false);
  const onActionRef = useRef(opts.onAction);
  onActionRef.current = opts.onAction;
  const debugRef = useRef<GestureDebug>({ frame: null, frames: 0, lastAction: null });
  const debug = opts.debug === true;

  /** `announceOff`: the student turned gestures off, so say the keyboard is back. Never on unmount. */
  const stop = useCallback((announceOff = false): void => {
    generationRef.current += 1;
    startingRef.current = false;
    const wasOn = controllerRef.current !== null;
    controllerRef.current?.stop();
    controllerRef.current = null;
    if (mountedRef.current) { setMode("keyboard"); setStarting(false); }
    // Main records camera on/off in its private local audit only; nothing leaves this computer (ADR 0011). Only a
    // camera that was reported on is reported off.
    if (wasOn) window.learnable?.reportCameraState("off");
    if (wasOn && announceOff) announce(`${vi.exam.gesture.cameraOff}. ${vi.exam.gesture.modeLabel}: ${vi.exam.gesture.keyboard}`);
  }, []);

  const start = useCallback(async (): Promise<void> => {
    if (!opts.settings.enabled || !videoRef.current || startingRef.current || controllerRef.current) return;
    const generation = ++generationRef.current;
    startingRef.current = true;
    setStarting(true);
    try {
      const controller = await startGestureRecognition({
        video: videoRef.current,
        deviceId: opts.cameraDeviceId ?? undefined,
        settings: opts.settings,
        // Gesture use is never logged or sent anywhere.
        onAction: (action, gestureCode) => {
          if (!mountedRef.current || generation !== generationRef.current) return;
          if (debug) debugRef.current.lastAction = { action, gesture: gestureCode, at: performance.now() };
          onActionRef.current(action);
        },
        ...(debug ? { onFrame: (frame: GestureFrame) => { debugRef.current.frame = frame; debugRef.current.frames += 1; } } : {}),
      });
      if (!mountedRef.current || generation !== generationRef.current) { controller.stop(); return; }
      controllerRef.current = controller;
      setMode("gesture");
      window.learnable?.reportCameraState("on");
      announce(vi.exam.gesture.cameraOn);
    } catch {
      if (!mountedRef.current || generation !== generationRef.current) return;
      // Không camera / tải model thất bại — nói thẳng, ở lại bàn phím (RULE-02).
      announce(vi.exam.gesture.notAvailable, { assertive: true });
      setMode("keyboard");
    } finally {
      if (generation === generationRef.current) {
        startingRef.current = false;
        if (mountedRef.current) setStarting(false);
      }
    }
  }, [opts.cameraDeviceId, opts.settings, debug]);

  const toggle = useCallback((): void => {
    if (mode === "gesture") stop(true);
    else void start();
  }, [mode, start, stop]);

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

  return { mode, starting, toggle, videoRef, offered: opts.settings.enabled, debug: debug ? debugRef : null };
}
