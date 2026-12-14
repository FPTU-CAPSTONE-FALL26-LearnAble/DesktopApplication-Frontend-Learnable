/* SYNCED FROM learnable-web — do not edit in this repo.
   Edit src/shared/... in learnable-web and run pnpm sync:ui. */
import { Check, CloudOff, Loader2, TriangleAlert } from "lucide-react";
import { cn } from "@/shared/ui/cn";
import { vi } from "@/shared/strings/vi";

export type SaveState = "saved" | "saving" | "offline" | "error";

const classNames: Record<SaveState, string> = {
  saved: "text-success-foreground",
  saving: "text-muted-foreground",
  offline: "bg-warning text-warning-foreground border border-warning-foreground/30",
  error: "text-destructive",
};

const icons: Record<SaveState, typeof Check> = {
  saved: Check,
  saving: Loader2,
  offline: CloudOff,
  error: TriangleAlert,
};

/**
 * Chỉ báo lưu bài luôn hiển thị (FR-06). Trạng thái = icon + chữ, không chỉ màu.
 * KHÔNG tự announce — save queue announce tại thời điểm sự kiện (NFR-12),
 * component này chỉ là lớp hiển thị.
 */
export function SaveStatus({ state }: { state: SaveState }) {
  // Read on each render, so the words follow the interface language.
  const text = vi.exam.saveStatus[state];
  const className = classNames[state];
  const Icon = icons[state];
  return (
    <p
      className={cn(
        "flex items-center gap-2 rounded-md px-3 py-1 font-medium",
        className,
      )}
    >
      <Icon aria-hidden className={cn("size-5", state === "saving" && "motion-safe:animate-spin")} />
      {text}
    </p>
  );
}
