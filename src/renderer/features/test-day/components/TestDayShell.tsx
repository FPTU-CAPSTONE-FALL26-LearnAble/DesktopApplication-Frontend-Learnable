import type { ReactNode } from "react";
import { Video, VideoOff } from "lucide-react";
import { cn } from "@/shared/ui/cn";
import { testDay as t } from "../strings";
import { StepTabs, type TestDayStep } from "./StepTabs";

export interface TestDayIdentity {
  name: string;
  studentId: string;
}

export interface TestDayCamera {
  label: string;
  /** Không có camera → nhập bằng bàn phím, phiên bị gắn cờ (spec TD-04). */
  warn?: boolean;
}

export interface TestDayShellProps {
  step: TestDayStep;
  /** Từ TD-02 trở đi; bỏ trống ở TD-01 (chưa đăng nhập). */
  identity?: TestDayIdentity;
  /** Từ khi TD-04 xong. */
  camera?: TestDayCamera;
  /** Thường là <TestDayFooter>. */
  footer: ReactNode;
  children: ReactNode;
}

/**
 * Khung chung TD-01 → TD-05 (spec §3, style B): thanh tab trên cùng + dải danh
 * tính ở mép phải, nội dung canh trái trên nền trắng (chỉ vùng này cuộn), footer
 * cố định ở đáy. Màn con tự render <h1> trong children.
 */
export function TestDayShell({ step, identity, camera, footer, children }: TestDayShellProps) {
  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-background text-foreground antialiased">
      <header className="flex shrink-0 flex-wrap items-stretch justify-between gap-x-6 border-b border-border">
        <StepTabs current={step} />
        {identity ? (
          <div className="flex flex-col items-end justify-center gap-1.5 px-6 py-3">
            <span className="text-base font-medium">
              {identity.name} · <span className="font-mono">{identity.studentId}</span>
            </span>
            <span className="flex flex-wrap justify-end gap-2">
              <span className="inline-flex items-center gap-2 rounded-full bg-success px-3 py-1 text-base font-medium text-success-foreground">
                <span aria-hidden className="size-2 rounded-full bg-success-foreground" />
                {t.identity.connected}
              </span>
              {camera ? (
                <span
                  className={cn(
                    "inline-flex items-center gap-2 rounded-full px-3 py-1 text-base font-medium",
                    camera.warn
                      ? "bg-warning text-warning-foreground"
                      : "bg-secondary text-secondary-foreground",
                  )}
                >
                  {camera.warn ? (
                    <VideoOff aria-hidden className="size-4.5" />
                  ) : (
                    <Video aria-hidden className="size-4.5" />
                  )}
                  {camera.label}
                </span>
              ) : null}
            </span>
          </div>
        ) : null}
      </header>

      <main id="main" className="min-h-0 flex-1 overflow-y-auto">
        <div className="flex w-full max-w-310 flex-col gap-5.5 px-12 py-10">{children}</div>
      </main>

      {footer}
    </div>
  );
}
