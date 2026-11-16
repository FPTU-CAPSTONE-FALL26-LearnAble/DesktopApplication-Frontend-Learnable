import type { ReactNode } from "react";
import { cn } from "@/shared/ui/cn";
import { testDay } from "../strings";

export type StatusBannerTone = "info" | "success" | "warning" | "danger";

const toneClass: Record<StatusBannerTone, string> = {
  info: "bg-info text-info-foreground",
  success: "bg-success text-success-foreground",
  warning: "bg-warning text-warning-foreground",
  danger: "border-2 border-destructive bg-background text-foreground",
};

/**
 * Băng trạng thái trong nội dung (MSG11/12, MSG29–31…). Giống StatusBand của
 * device check: CHỈ là lớp thị giác — màn gọi announce() để đọc, KHÔNG gắn
 * aria-live ở đây, nếu không NVDA đọc hai lần. Icon trang trí; trạng thái có chữ.
 */
export function StatusBanner({
  tone,
  icon,
  children,
  className,
}: {
  tone: StatusBannerTone;
  icon?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    // Named by the kind of message, so Read aloud says "Status. …" or "Problem. …" when the banner is reached.
    <div
      role="group"
      aria-label={testDay.common.bannerLabel[tone]}
      className={cn(
        "flex max-w-[45.5em] items-center gap-[0.75em] rounded-lg px-[1.1em] py-[0.9em] text-[calc(1.375rem*var(--text-scale))]/snug font-semibold",
        toneClass[tone],
        className,
      )}
    >
      {icon ? (
        <span aria-hidden className="flex shrink-0 [&_svg]:size-[1.25em]">
          {icon}
        </span>
      ) : null}
      <span data-readable>{children}</span>
    </div>
  );
}
