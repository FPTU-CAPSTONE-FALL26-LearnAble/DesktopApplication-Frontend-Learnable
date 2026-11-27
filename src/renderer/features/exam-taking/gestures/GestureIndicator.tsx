import { Camera, CameraOff, Hand, Keyboard } from "lucide-react";
import { Button } from "@/shared/ui/primitives/button";
import { strings } from "@/strings";
import type { InputMode } from "./model";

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
      {/* A toggle: its visible text is its whole name ("Gesture input"), the same in both states, so voice control
          users say what they see (WCAG 2.5.3). `aria-pressed` and the filled style say whether gestures are on; the
          mode line above names the current input. */}
      {offered ? (
        <Button variant={gestureOn ? "default" : "secondary"} onClick={onToggle} disabled={starting} aria-pressed={gestureOn}>
          <Hand aria-hidden className="size-5" />
          {strings.examPlayer.gestureToggle}
        </Button>
      ) : null}
    </div>
  );
}
