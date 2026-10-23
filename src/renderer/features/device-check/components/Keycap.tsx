import type { ReactNode } from "react";

/**
 * Chip phím tắt (vd. "Ctrl + Enter") theo wireframe. Trang trí thuần — `aria-hidden`
 * để không lọt vào accessible name của nút; phím tắt được truyền qua `aria-keyshortcuts`
 * trên nút và qua lời đọc, nên screen reader không bị đọc "Ctrl Enter" thừa.
 */
export function Keycap({ children }: { children: ReactNode }) {
  return (
    <kbd
      aria-hidden
      className="inline-flex items-center rounded border border-border bg-background px-1.5 py-0.5 text-sm font-medium whitespace-nowrap text-foreground"
    >
      {children}
    </kbd>
  );
}
