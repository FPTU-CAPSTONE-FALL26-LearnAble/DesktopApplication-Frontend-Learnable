import { useEffect, useId, useState } from "react";
import { Camera, CameraOff, Hand, Keyboard, TriangleAlert, X } from "lucide-react";
import { Alert, AlertAction, AlertDescription } from "@/shared/ui/primitives/alert";
import { Button } from "@/shared/ui/primitives/button";
import { Switch } from "@/shared/ui/primitives/switch";
import { examPlayer, strings } from "@/strings";
import type { InputMode } from "./model";

/**
 * The switch's fixed name (WCAG 2.5.3: visible label matches accessible name). With `role="switch"` and `aria-checked`,
 * screen readers announce "Gesture input, switch, on / off".
 */
export const GESTURE_TOGGLE_LABEL = examPlayer.gestureToggle.label;

/** How long the floating fallback notice stays visible before auto-hiding (paused on hover/focus). */
export const GESTURE_NOTICE_AUTO_HIDE_MS = 8_000;

/**
 * Chỉ báo chế độ nhập + trạng thái camera (FR-05, RULE-08 — sinh viên luôn
 * biết camera đang bật hay tắt). Trạng thái = icon + chữ, không chỉ màu.
 */
export function GestureIndicator({
  mode,
  starting,
  onToggle,
  offered = true,
  shortcut,
  notice = null,
  onDismissNotice,
}: {
  mode: InputMode;
  starting: boolean;
  onToggle: () => void;
  /** False when the university disabled gesture input: the keyboard is the only input and no switch is shown. */
  offered?: boolean;
  /** ARIA key shortcut token (e.g. "Alt+G") when the keyboard twin is active on this screen. */
  shortcut?: string;
  /** Visible fallback notice (e.g. MSG15 when hand detection is lost); already announced via the shared announcer. */
  notice?: string | null;
  /** Dismisses the floating fallback notice without re-enabling gestures. */
  onDismissNotice?: () => void;
}) {
  const gestureOn = mode === "gesture";
  const switchId = useId();
  const showingNotice = Boolean(notice && !gestureOn);
  const [noticeHovered, setNoticeHovered] = useState(false);
  const [noticeFocused, setNoticeFocused] = useState(false);

  useEffect(() => {
    if (!showingNotice) {
      setNoticeHovered(false);
      setNoticeFocused(false);
      return;
    }
    if (noticeHovered || noticeFocused || !onDismissNotice) return;
    const timer = setTimeout(onDismissNotice, GESTURE_NOTICE_AUTO_HIDE_MS);
    return () => clearTimeout(timer);
  }, [showingNotice, notice, noticeHovered, noticeFocused, onDismissNotice]);
  return (
    <div className="relative flex items-center gap-3 whitespace-nowrap">
      {!offered ? (
        <p className="inline-flex shrink-0 items-center gap-2 text-base font-medium text-foreground">
          <Keyboard aria-hidden className="size-[calc(1.25rem*var(--text-scale))] shrink-0" />
          <span>
            {strings.exam.gesture.modeLabel}: {strings.exam.gesture.keyboard}
          </span>
        </p>
      ) : null}
      <p className="inline-flex shrink-0 items-center gap-2 text-base font-medium text-foreground">
        {gestureOn ? (
          <Camera aria-hidden className="size-[calc(1.25rem*var(--text-scale))] shrink-0" />
        ) : (
          <CameraOff aria-hidden className="size-[calc(1.25rem*var(--text-scale))] shrink-0" />
        )}
        <span className="min-w-[6.5em]">
          {gestureOn ? strings.exam.gesture.cameraOn : strings.exam.gesture.cameraOff}
        </span>
      </p>
      {offered ? (
        <div className="inline-flex shrink-0 items-center gap-2.5 rounded border border-border-strong bg-background pr-[0.75em] text-base font-medium text-foreground shadow-xs">
          <label
            htmlFor={switchId}
            className={`inline-flex items-center gap-2 self-stretch py-[0.75em] pl-[0.75em] select-none ${
              starting ? "cursor-not-allowed opacity-40" : "cursor-pointer"
            }`}
          >
            <Hand aria-hidden className="size-[calc(1.25rem*var(--text-scale))] shrink-0" />
            <span>{examPlayer.gestureToggle.label}</span>
          </label>
          <Switch
            id={switchId}
            checked={gestureOn}
            disabled={starting}
            aria-keyshortcuts={shortcut}
            onCheckedChange={(checked) => {
              if (checked !== gestureOn) onToggle();
            }}
          />
        </div>
      ) : null}
      {showingNotice ? (
        <div className="pointer-events-none absolute top-full right-0 z-40 mt-2 w-max max-w-[min(28rem,calc(100vw-2rem))] whitespace-normal">
          <Alert
            role="note"
            data-testid="gesture-fallback-notice"
            onMouseEnter={() => setNoticeHovered(true)}
            onMouseLeave={() => setNoticeHovered(false)}
            onFocus={() => setNoticeFocused(true)}
            onBlur={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget)) setNoticeFocused(false);
            }}
            className="pointer-events-auto items-center border-2 border-warning-foreground bg-card text-base shadow-lg"
          >
            <TriangleAlert aria-hidden className="size-5 text-warning-foreground" />
            <AlertDescription className="col-start-2 text-base font-medium text-foreground">
              {notice}
            </AlertDescription>
            {onDismissNotice ? (
              <AlertAction className="top-1/2 right-2 -translate-y-1/2">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-exam"
                  aria-label={examPlayer.gestureToggle.dismissNotice}
                  onClick={onDismissNotice}
                >
                  <X aria-hidden />
                </Button>
              </AlertAction>
            ) : null}
          </Alert>
        </div>
      ) : null}
    </div>
  );
}
