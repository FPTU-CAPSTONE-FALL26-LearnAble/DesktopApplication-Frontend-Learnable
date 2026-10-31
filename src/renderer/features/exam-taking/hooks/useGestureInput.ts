import { useCallback, useEffect, useRef, useState } from "react";
import { announce } from "@/shared/a11y/announcer";
import { vi } from "@/shared/strings/vi";
import { startGestureRecognition, type GestureAction, type GestureController } from "@/lib/gesture/recognizer";
import { logGestureEvent } from "@/api/gesture";
import { reportCameraEvent } from "@/features/proctoring";

export type InputMode = "keyboard" | "gesture";

/**
 * FR-05 / FR-30 / RULE-02: cử chỉ là chế độ nhập BỔ SUNG — bàn phím luôn hoạt
 * động song song. Bật thất bại (không camera, không model) → nói rõ và ở lại
 * bàn phím, không bao giờ chặn thi.
 */
export function useGestureInput(opts: {
  sessionId: string;
  onAction: (action: GestureAction) => void;
  /** Camera đã đạt ở TD-04 — mở đúng thiết bị đó; null = mặc định của OS. */
  cameraDeviceId?: string | null;
  /** true → tự bật một lần khi sẵn sàng (TD-04 báo cử chỉ dùng được). */
  autoStart?: boolean;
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

  const stop = useCallback((): void => {
    generationRef.current += 1;
    startingRef.current = false;
    controllerRef.current?.stop();
    controllerRef.current = null;
    if (mountedRef.current) { setMode("keyboard"); setStarting(false); }
    window.learnable?.reportCameraState("off");
    reportCameraEvent(opts.sessionId, "camera-off");
  }, [opts.sessionId]);

  const start = useCallback(async (): Promise<void> => {
    if (!videoRef.current || startingRef.current || controllerRef.current) return;
    const generation = ++generationRef.current;
    startingRef.current = true;
    setStarting(true);
    try {
      const controller = await startGestureRecognition({
        video: videoRef.current,
        deviceId: opts.cameraDeviceId ?? undefined,
        onAction: (action, gesture) => {
          if (!mountedRef.current || generation !== generationRef.current) return;
          onActionRef.current(action);
          // API-08: log tần suất thấp cho nhật ký giám thị (FR-21) — không chặn UI
          void logGestureEvent({
            sessionId: opts.sessionId,
            gesture,
            action,
            at: new Date().toISOString(),
          }).catch(() => {});
        },
      });
      if (!mountedRef.current || generation !== generationRef.current) { controller.stop(); return; }
      controllerRef.current = controller;
      setMode("gesture");
      window.learnable?.reportCameraState("on");
      announce(vi.exam.gesture.cameraOn);
      reportCameraEvent(opts.sessionId, "camera-on");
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
  }, [opts.sessionId, opts.cameraDeviceId]);

  const toggle = useCallback((): void => {
    if (mode === "gesture") stop();
    else void start();
  }, [mode, start, stop]);

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; autoStarted.current = false; stop(); };
  }, [stop]);

  // Tự bật đúng một lần; SV tắt đi thì không bật lại (RULE-02: cử chỉ là bổ sung).
  useEffect(() => {
    if (!opts.autoStart || autoStarted.current || !videoRef.current) return;
    autoStarted.current = true;
    void start();
  }, [opts.autoStart, start]);

  return { mode, starting, toggle, videoRef };
}
