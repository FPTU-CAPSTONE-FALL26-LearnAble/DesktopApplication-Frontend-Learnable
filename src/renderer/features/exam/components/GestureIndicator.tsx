import { Camera, CameraOff, Hand, Keyboard } from "lucide-react";
import { Button } from "@/shared/ui/primitives/Button";
import { vi } from "@/shared/strings/vi";
import type { InputMode } from "@/features/exam/hooks/useGestureInput";

/**
 * Chỉ báo chế độ nhập + trạng thái camera (FR-05, RULE-08 — sinh viên luôn
 * biết camera đang bật hay tắt). Trạng thái = icon + chữ, không chỉ màu.
 */
export function GestureIndicator({
  mode,
  starting,
  onToggle,
}: {
  mode: InputMode;
  starting: boolean;
  onToggle: () => void;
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
      <Button variant="secondary" onClick={onToggle} disabled={starting} aria-pressed={gestureOn}>
        {gestureOn ? vi.exam.gesture.keyboard : vi.exam.gesture.gesture}
      </Button>
    </div>
  );
}
