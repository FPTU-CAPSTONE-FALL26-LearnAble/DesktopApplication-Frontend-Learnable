import type { ReactNode } from "react";

/**
 * Chip phím tắt (vd. "Ctrl + Enter"). Trang trí thuần — `aria-hidden` để không
 * lọt vào accessible name của nút; phím tắt được truyền qua `aria-keyshortcuts`
 * trên nút và qua lời đọc, nên screen reader không bị đọc "Ctrl Enter" thừa.
 *
 * `onPrimary`: chip đặt trên nền primary (nút chính) — nền trắng, chữ đậm.
 */
export function Keycap({
  children,
  tone = "default",
}: {
  children: ReactNode;
  tone?: "default" | "onPrimary";
}) {
  const look =
    tone === "onPrimary"
      ? "bg-background text-foreground"
      : "border border-input bg-background text-foreground shadow-[0_1px_0_var(--border)]";
  return (
    <kbd
      aria-hidden
      className={`inline-flex items-center rounded-md px-2 py-0.5 font-sans text-sm font-semibold whitespace-nowrap ${look}`}
    >
      {children}
    </kbd>
  );
}
