import type { ReactNode } from "react";

export type StatusTone = "neutral" | "success" | "info" | "danger";

const toneClass: Record<StatusTone, string> = {
  neutral: "border-y border-border bg-secondary text-foreground",
  success: "bg-success text-success-foreground",
  info: "bg-info text-info-foreground",
  danger: "border-y border-destructive/25 bg-destructive/8 text-foreground",
};

/**
 * Dải trạng thái full-width trong thẻ. CHỈ là lớp thị giác: lời đọc đi qua kênh
 * `announce()` duy nhất của hook (announcer.ts) — KHÔNG gắn aria-live ở đây, nếu
 * không NVDA đọc mỗi trạng thái hai lần. Icon là trang trí; trạng thái có chữ.
 */
export function StatusBand({
  tone = "neutral",
  icon,
  children,
}: {
  tone?: StatusTone;
  icon?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div
      className={`flex items-center justify-center gap-[0.75em] px-10 py-[1.125em] text-center text-base font-semibold ${toneClass[tone]}`}
    >
      {icon ? (
        <span aria-hidden className="flex shrink-0 [&_svg]:size-[1.375em]">
          {icon}
        </span>
      ) : null}
      <span>{children}</span>
    </div>
  );
}
