import { Camera, CameraOff, Hand, Keyboard, TriangleAlert } from "lucide-react";
import { Button } from "@/shared/ui/primitives/button";
import { strings } from "@/strings";
import type { InputMode } from "./model";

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
  notice = null,
}: {
  mode: InputMode;
  starting: boolean;
  onToggle: () => void;
  /** False when the university disabled gesture input: the keyboard is the only input and no switch is shown. */
  offered?: boolean;
  /** Visible fallback notice (e.g. MSG15 when hand detection is lost); already announced via the shared announcer. */
  notice?: string | null;
}) {
  const gestureOn = mode === "gesture";
  return (
    <div className="flex flex-wrap items-center gap-3">
      <p className="flex items-center gap-2 font-medium">
        {gestureOn ? (
          <Hand aria-hidden className="size-5" />
        ) : (
          <Keyboard aria-hidden className="size-5" />
        )}
        {strings.exam.gesture.modeLabel}:{" "}
        {gestureOn ? strings.exam.gesture.gesture : strings.exam.gesture.keyboard}
      </p>
      <p className="flex items-center gap-2 font-medium">
        {gestureOn ? (
          <Camera aria-hidden className="size-5" />
        ) : (
          <CameraOff aria-hidden className="size-5" />
        )}
        {gestureOn ? strings.exam.gesture.cameraOn : strings.exam.gesture.cameraOff}
      </p>
      {offered ? (
        <Button variant="secondary" onClick={onToggle} disabled={starting} aria-pressed={gestureOn} aria-label={GESTURE_TOGGLE_LABEL}>
          {gestureOn ? strings.exam.gesture.keyboard : strings.exam.gesture.gesture}
        </Button>
      ) : null}
      {notice && !gestureOn ? (
        <p className="flex items-center gap-2 rounded-md border border-border bg-muted px-3 py-1 text-sm font-medium text-foreground">
          <TriangleAlert aria-hidden className="size-4 shrink-0" />
          <span>{notice}</span>
        </p>
      ) : null}
    </div>
  );
}
