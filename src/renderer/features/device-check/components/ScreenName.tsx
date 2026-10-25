import type { ReactNode } from "react";

/** Tên màn ở bên phải thanh trên cùng của AssessmentPlayerShell. */
export function ScreenName({ children }: { children: ReactNode }) {
  return (
    <span className="pr-4 text-base font-medium text-muted-foreground">
      {children}
    </span>
  );
}
