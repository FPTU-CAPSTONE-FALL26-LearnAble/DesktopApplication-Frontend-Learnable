import { Camera, CameraOff, Hand, Keyboard } from "lucide-react";
import { Button } from "@/shared/ui/primitives/button";
import { vi } from "@/shared/strings/vi";
import type { InputMode } from "../hooks/useGestureInput";

/**
 * The switch's fixed name: with `aria-pressed` it reads "Gesture input, pressed" while gestures are on. The visible
 * text names what pressing it switches to. A local constant because the string catalog is synced from web.
 */
export const GESTURE_TOGGLE_LABEL = "Gesture input";

/**
 * Chỉ báo chế độ nhập + trạng thái camera (FR-05, RULE-08 — sinh viên luôn
 * biết camera đang bật hay tắt). Trạng thái = icon + chữ, không chỉ màu.
 */
export function GestureIndicator({
  mode,
  starting,
  onToggle,
  offered = true,
}: {
  mode: InputMode;
  starting: boolean;
  onToggle: () => void;
  /** False when the university disabled gesture input: the keyboard is the only input and no switch is shown. */
  offered?: boolean;
}) {
  const gestureOn = mode === "gesture";
  return (
    <div className="flex items-center gap-3">
      <p className="flex items-center gap-2 font-medium">
        {gestureOn ? (
          <Hand aria-hidden className="size-5" />
        ) : (
          <Keyboard aria-hidden className="size-5" />
        )}
        {vi.exam.gesture.modeLabel}:{" "}
        {gestureOn ? vi.exam.gesture.gesture : vi.exam.gesture.keyboard}
      </p>
      <p className="flex items-center gap-2 font-medium">
        {gestureOn ? (
          <Camera aria-hidden className="size-5" />
        ) : (
          <CameraOff aria-hidden className="size-5" />
        )}
        {gestureOn ? vi.exam.gesture.cameraOn : vi.exam.gesture.cameraOff}
      </p>
      {offered ? (
        <Button variant="secondary" onClick={onToggle} disabled={starting} aria-pressed={gestureOn} aria-label={GESTURE_TOGGLE_LABEL}>
          {gestureOn ? vi.exam.gesture.keyboard : vi.exam.gesture.gesture}
        </Button>
      ) : null}
    </div>
  );
}
