import { useEffect } from "react";
import type { DeviceResult } from "@shared/domain/devices";
import { DEFAULT_GESTURE_SETTINGS } from "@shared/domain/gestures";
import { GESTURE_PREVIEW } from "../components/GestureCamera";
import { applyGestureAction, readFocusedContent, type GestureTarget } from "../gestureActions";
import { useGestureInput } from "./useGestureInput";

/**
 * Gesture input for a live attempt. Gestures act only while the student could do the same by keyboard (`blocked` is
 * false); reading the focused content changes nothing, so it always works. The camera goes off once the attempt is
 * submitted.
 */
export function useAttemptGestures({ deviceResult, canStart, blocked, submitted, target }: {
  deviceResult: DeviceResult | null;
  /** The camera may start by itself: the attempt is open and editable. */
  canStart: boolean;
  blocked: boolean;
  submitted: boolean;
  /** The questions, navigation and answers gestures act on. */
  target: GestureTarget;
}) {
  // Without a device check (development preview) the built-in gesture settings apply.
  const settings = deviceResult?.gestures ?? DEFAULT_GESTURE_SETTINGS;
  const gesture = useGestureInput({
    settings,
    cameraDeviceId: deviceResult?.cameraDeviceId ?? null,
    debug: GESTURE_PREVIEW,
    autoStart: canStart && Boolean(deviceResult?.cameraOk && deviceResult.gestureAvailable),
    // useGestureInput always calls the latest onAction, so these values are current.
    onAction: action => {
      if (action === "read") { readFocusedContent(); return; }
      if (blocked) return;
      applyGestureAction(action, target);
    },
  });

  const { mode, toggle } = gesture;
  useEffect(() => { if (submitted && mode === "gesture") toggle(); }, [submitted, mode, toggle]);

  return { ...gesture, settings };
}
