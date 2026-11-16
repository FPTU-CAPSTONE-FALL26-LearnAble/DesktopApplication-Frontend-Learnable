import type { ReactNode } from "react";
import { Video, VideoOff } from "lucide-react";
import { cn } from "@/shared/ui/cn";
import { A11ySettingsButton } from "@/features/a11y-profile";
import { useA11ySettings } from "@/features/a11y-profile";
import { testDay as t } from "../strings";
import { StepTabs, type TestDayStep } from "./StepTabs";
import { useTestDayState } from "../store/testDayStore";
import { testDayController } from "../runtime";

/**
 * True while the shell's own alert says that exam entry could not be verified. That alert is the only voice for
 * this case: screens that also report a load error must not announce it again.
 */
export function useEntryStatusFailed(): boolean {
  return useTestDayState((s) => Boolean(s.context.enrollment?.scheduleId && s.context.error === "load"));
}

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
 * Khung chung TD-01 → TD-05 (spec §3): stepper trên cùng + dải danh
 * tính ở mép phải, nội dung canh trái trên nền trắng (chỉ vùng này cuộn), footer
 * cố định ở đáy. Màn con tự render <h1> trong children.
 *
 * Chữ từ 150% (nút Accessibility): header + footer phình theo chữ và chiếm quá
 * nửa khung, nên cả trang cuộn chung thay vì ghim hai thanh này (WCAG 1.4.10).
 */
export function TestDayShell({
  step,
  identity,
  camera,
  footer,
  children,
}: TestDayShellProps) {
  const pageScroll = useA11ySettings((s) => s.textScale >= 150);
  const statusFailed = useEntryStatusFailed();

  return (
    <div
      className={cn(
        "flex flex-col bg-background text-foreground antialiased",
        pageScroll ? "min-h-dvh" : "h-dvh overflow-hidden max-sm:h-auto max-sm:min-h-dvh max-sm:overflow-visible",
      )}
    >
      <header className="flex shrink-0 flex-wrap items-stretch justify-between gap-x-6 border-b border-border">
        <StepTabs current={step} />
        <div className="ml-auto flex min-w-0 max-w-full flex-wrap items-center justify-end gap-4 pr-0.5">
          {identity ? (
            <div role="group" aria-label={t.identity.label} className="flex min-w-0 flex-col items-end justify-center gap-1 px-3 py-3 max-sm:basis-full">
              <span data-readable className="text-right text-base font-medium wrap-anywhere">
                {identity.name} ·{" "}
                <span className="font-mono">{identity.studentId}</span>
              </span>
              <span className="flex flex-wrap justify-end gap-2">
                <span data-readable className="inline-flex items-center gap-2 text-base font-medium text-success-foreground">
                  <span
                    aria-hidden
                    className="size-[0.5em] rounded-full bg-success-foreground"
                  />
                  {t.identity.connected}
                </span>
                {camera ? (
                  <span
                    data-readable
                    className={cn(
                      "inline-flex min-w-0 items-center gap-[0.5em] rounded-full px-[0.75em] py-[0.25em] text-base font-medium wrap-anywhere [&>svg]:shrink-0",
                      camera.warn
                        ? "bg-warning text-warning-foreground"
                        : "bg-secondary text-secondary-foreground",
                    )}
                  >
                    {camera.warn ? (
                      <VideoOff aria-hidden className="size-[1.125em]" />
                    ) : (
                      <Video aria-hidden className="size-[1.125em]" />
                    )}
                    {camera.label}
                  </span>
                ) : null}
              </span>
            </div>
          ) : null}
          <A11ySettingsButton />
        </div>
      </header>

      <main
        id="main"
        className={cn("flex-1", !pageScroll && "min-h-0 overflow-y-auto max-sm:overflow-visible")}
      >
        <div className="flex w-full max-w-310 flex-col gap-5.5 px-12 py-10">
          {statusFailed ? <div role="alert">
            Exam entry could not be verified. Check your connection and try again.
            <button type="button" onClick={() => void testDayController.retryLoad()}>Retry entry status</button>
          </div> : null}
          {children}
        </div>
      </main>

      {footer}
    </div>
  );
}
