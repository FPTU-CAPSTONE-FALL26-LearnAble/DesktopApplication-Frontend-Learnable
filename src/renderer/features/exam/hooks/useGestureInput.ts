import { useCallback, useEffect, useRef, useState } from "react";
import { announce } from "@/shared/a11y/announcer";
import { vi } from "@/shared/strings/vi";
import { startGestureRecognition, type GestureAction, type GestureController } from "@/lib/gesture/recognizer";
import { logGestureEvent } from "@/api/gesture";
import { logProctoringEvent } from "@/api/proctoring";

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
  const onActionRef = useRef(opts.onAction);
  onActionRef.current = opts.onAction;

  const stop = useCallback((): void => {
    controllerRef.current?.stop();
    controllerRef.current = null;
    setMode("keyboard");
    window.learnable?.reportCameraState("off");
    void logProctoringEvent({
      sessionId: opts.sessionId,
      type: "camera-off",
      at: new Date().toISOString(),
    }).catch(() => {});
  }, [opts.sessionId]);

  const start = useCallback(async (): Promise<void> => {
    if (!videoRef.current || starting) return;
    setStarting(true);
    try {
      controllerRef.current = await startGestureRecognition({
        video: videoRef.current,
        deviceId: opts.cameraDeviceId ?? undefined,
        onAction: (action, gesture) => {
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
      setMode("gesture");
      window.learnable?.reportCameraState("on");
      announce(vi.exam.gesture.cameraOn);
      void logProctoringEvent({
        sessionId: opts.sessionId,
        type: "camera-on",
        at: new Date().toISOString(),
      }).catch(() => {});
    } catch {
      // Không camera / tải model thất bại — nói thẳng, ở lại bàn phím (RULE-02).
      announce(vi.exam.gesture.notAvailable, { assertive: true });
      setMode("keyboard");
    } finally {
      setStarting(false);
    }
  }, [opts.sessionId, opts.cameraDeviceId, starting]);

  const toggle = useCallback((): void => {
    if (mode === "gesture") stop();
    else void start();
  }, [mode, start, stop]);

  useEffect(() => stop, [stop]);

  // Tự bật đúng một lần; SV tắt đi thì không bật lại (RULE-02: cử chỉ là bổ sung).
  const autoStarted = useRef(false);
  useEffect(() => {
    if (!opts.autoStart || autoStarted.current || !videoRef.current) return;
    autoStarted.current = true;
    void start();
  }, [opts.autoStart, start]);

  return { mode, starting, toggle, videoRef };
}
