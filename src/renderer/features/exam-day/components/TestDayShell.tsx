import type { ReactNode } from "react";
import { ArrowLeft, Video, VideoOff } from "lucide-react";
import { Button } from "@/shared/ui/primitives/button";
import { cn } from "@/shared/ui/cn";
import { useA11ySettings } from "@/features/a11y-profile";
import { testDay as t } from "@/strings";
import { StepTabs, type TestDayStep } from "./StepTabs";
import { useTestDayState } from "../store/testDayStore";
import { testDayController } from "../runtime";
import { canStepBack } from "../machine/testDayMachine";

/**
 * True while the shell's own alert says that exam entry could not be verified. That alert is the only voice for
 * this case: screens that also report a load error must not announce it again.
 */
export function useEntryStatusFailed(): boolean {
  return useTestDayState((s) => Boolean(s.context.enrollment?.scheduleId && s.context.error === "load"));
}

export interface TestDayIdentity {
  name: string;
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
  /** "form" for the sign-in and password screens (35rem); everything else is "content" (56.25rem). */
  width?: "form" | "content";
  children: ReactNode;
}

/**
 * Khung chung TD-01 → TD-05 (spec §3): stepper giữa đầu màn + dải danh tính ở
 * mép phải, nội dung là một cột canh giữa (chỉ vùng này cuộn), footer cố định ở
 * đáy. Màn con tự render <h1> và đoạn giới thiệu ngay sau; shell canh giữa hai phần đó.
 *
 * Chữ từ 150% (nút Accessibility): header + footer phình theo chữ và chiếm quá
 * nửa khung, nên cả trang cuộn chung thay vì ghim hai thanh này (WCAG 1.4.10).
 */
export function TestDayShell({
  step,
  identity,
  camera,
  footer,
  width = "content",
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
      {/* Always centred. From lg three columns put identity on the right; below it identity moves under the stepper. */}
      <header className="grid shrink-0 grid-cols-1 justify-items-center border-b border-border lg:grid-cols-[minmax(0,1fr)_minmax(0,46rem)_minmax(0,1fr)] lg:gap-x-6">
        {import.meta.env.DEV ? <DevStepBack /> : <span aria-hidden className="max-lg:hidden" />}
        <StepTabs current={step} />
        <div className="flex min-w-0 max-w-full flex-wrap items-center justify-center gap-4 pr-0.5 lg:justify-self-end lg:justify-end">
          {identity ? (
            <div role="group" aria-label={t.identity.label} className="flex min-w-0 flex-col items-end justify-center gap-1 px-3 py-3 max-sm:basis-full">
              <span data-readable className="text-right text-base font-medium wrap-anywhere">
                {identity.name}
              </span>
              {camera ? (
                <span className="flex flex-wrap justify-end gap-2">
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
                </span>
              ) : null}
            </div>
          ) : null}
        </div>
      </header>

      <main
        id="main"
        className={cn("flex-1", !pageScroll && "min-h-0 overflow-y-auto max-sm:overflow-visible")}
      >
        <div
          className={cn(
            "mx-auto flex w-full flex-col gap-4 px-12 py-6",
            "[&>h1]:text-center [&>h1+section]:text-center [&>h1+section_p]:mx-auto",
            width === "form" ? "max-w-[calc(35rem+6rem)]" : "max-w-[calc(56.25rem+6rem)]",
          )}
        >
          {statusFailed ? <div role="alert">
            Exam entry could not be verified. Check your connection and try again.
            <button type="button" onClick={() => void testDayController.retryLoad()}>{t.retryEntryStatus}</button>
          </div> : null}
          {children}
        </div>
      </main>

      {footer}
    </div>
  );
}

/**
 * Development builds only: back to the previous test-day screen, to look at it again without a new attempt. It shares
 * "Choose another exam" (one step back); status reads resume after the usual pause, then the flow moves on as usual.
 */
function DevStepBack() {
  const available = useTestDayState(canStepBack);
  return (
    <div className="flex items-center px-3 py-3 lg:justify-self-start">
      {available ? (
        <Button variant="outline" size="lg" onClick={() => testDayController.chooseAnother(true)}>
          <ArrowLeft aria-hidden />
          Back (dev)
        </Button>
      ) : null}
    </div>
  );
}
