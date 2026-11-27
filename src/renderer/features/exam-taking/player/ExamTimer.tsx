import { Clock } from "lucide-react";
import { cn } from "@/shared/ui/cn";
import { strings } from "@/strings";

/**
 * Đồng hồ đếm ngược SCR-03. KHÔNG aria-live — đọc mỗi giây là tra tấn NVDA;
 * các mốc phút được useExamTimer announce qua kênh chung.
 */
/** `deadlineAt`: the deadline being counted down to, kept on the clock as machine-readable `datetime`. */
export function ExamTimer({ remainingMs, deadlineAt }: { remainingMs: number; deadlineAt?: string }) {
  const totalSeconds = Math.floor(remainingMs / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  const critical = totalSeconds <= 5 * 60;
  // The accessibility tree changes once a minute, never every second: a name or text change under a screen
  // reader's reading position interrupts its speech. The ticking clock is visual only.
  const spokenMinutes = Math.max(1, Math.ceil(totalSeconds / 60));

  return (
    <p
      className={cn(
        "flex items-center gap-2 rounded-md px-3 py-1 font-semibold tabular-nums text-lg",
        critical && "bg-warning text-warning-foreground",
      )}
    >
      <Clock aria-hidden className="size-5" />
      <span className="sr-only">{`${strings.exam.timerLabel}: about ${spokenMinutes} ${spokenMinutes === 1 ? "minute" : "minutes"}`}</span>
      {/* Visible label: the clock alone does not say what it counts. */}
      <span aria-hidden className="font-medium">{strings.exam.timerLabel}</span>
      <time aria-hidden dateTime={deadlineAt}>{String(minutes).padStart(2, "0")}:{String(seconds).padStart(2, "0")}</time>
    </p>
  );
}
