import { Clock } from "lucide-react";
import { cn } from "@/shared/ui/cn";
import { vi } from "@/shared/strings/vi";

/**
 * Đồng hồ đếm ngược SCR-03. KHÔNG aria-live — đọc mỗi giây là tra tấn NVDA;
 * các mốc phút được useExamTimer announce qua kênh chung.
 */
export function ExamTimer({ remainingMs }: { remainingMs: number }) {
  const totalSeconds = Math.floor(remainingMs / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  const critical = totalSeconds <= 5 * 60;

  return (
    <p
      aria-label={`${vi.exam.timerLabel}: ${minutes} minutes ${seconds} seconds`}
      className={cn(
        "flex items-center gap-2 rounded-md px-3 py-1 font-semibold tabular-nums text-lg",
        critical && "bg-warning text-warning-foreground",
      )}
    >
      <Clock aria-hidden className="size-5" />
      {String(minutes).padStart(2, "0")}:{String(seconds).padStart(2, "0")}
    </p>
  );
}
