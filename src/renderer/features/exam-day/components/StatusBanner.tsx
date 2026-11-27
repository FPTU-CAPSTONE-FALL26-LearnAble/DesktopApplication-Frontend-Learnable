import type { ReactNode } from "react";
import { cn } from "@/shared/ui/cn";
import { testDay } from "@/strings";

export type StatusBannerTone = "info" | "success" | "warning" | "danger";

const toneClass: Record<StatusBannerTone, string> = {
  info: "bg-info text-info-foreground",
  success: "bg-success text-success-foreground",
  warning: "bg-warning text-warning-foreground",
  // No error fill token yet: tint the background with the error red; the text uses the error token itself.
  danger: "bg-[color-mix(in_srgb,var(--destructive)_10%,var(--background))] text-destructive",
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
  id,
}: {
  tone: StatusBannerTone;
  icon?: ReactNode;
  children: ReactNode;
  className?: string;
  /** On the message text alone (not the icon or the banner's name), for a heading to be described by it. */
  id?: string;
}) {
  return (
    // Named by the kind of message, so Read aloud says "Status. …" or "Problem. …" when the banner is reached.
    <div
      role="group"
      aria-label={testDay.common.bannerLabel[tone]}
      className={cn(
        "flex w-full items-center gap-[0.75em] rounded-lg px-[1.1em] py-[0.9em] text-base/snug font-semibold",
        toneClass[tone],
        className,
      )}
    >
      {icon ? (
        <span aria-hidden className="flex shrink-0 [&_svg]:size-[1.25em]">
          {icon}
        </span>
      ) : null}
      <span id={id} data-readable>{children}</span>
    </div>
  );
}
