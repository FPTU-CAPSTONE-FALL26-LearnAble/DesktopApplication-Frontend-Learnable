import type { ReactNode } from "react";
import { cn } from "@/shared/ui/cn";
import { testDay } from "@/strings";

export type StatusBannerTone = "info" | "success" | "warning" | "danger";

const toneClass: Record<StatusBannerTone, string> = {
  info: "bg-info text-info-foreground",
  success: "bg-success text-success-foreground",
  warning: "bg-warning text-warning-foreground",
  // No error fill token yet: tint the background with the error red. The text is the error red moved a quarter of the
  // way to the page's own text colour: the plain token on its tint was 4.0:1 in the light theme (WCAG 1.4.3 needs 4.5).
  danger:
    "bg-[color-mix(in_srgb,var(--destructive)_10%,var(--background))] text-[color-mix(in_srgb,var(--destructive)_75%,var(--foreground))]",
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
      <span data-readable>{children}</span>
    </div>
  );
}
