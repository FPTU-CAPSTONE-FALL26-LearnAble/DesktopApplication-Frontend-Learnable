import type { ReactNode } from "react";
import { ArrowLeft, Video, VideoOff } from "lucide-react";
import { Alert, AlertDescription } from "@/shared/ui/primitives/alert";
import { Badge } from "@/shared/ui/primitives/badge";
import { Button } from "@/shared/ui/primitives/button";
import { cn } from "@/shared/ui/cn";
import { A11ySettingsButton, useA11ySettings } from "@/features/a11y-profile";
import { LanguageSwitch } from "@/lib/i18n/LanguageSwitch";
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
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-x-6 gap-y-3 border-b-2 border-input-border px-8 py-4">
        {/* From 150 % text the steps claim a row of their own size, so the buttons beside them wrap below
            rather than squeeze the step names (stepper.css scales the same way). */}
        <div className={cn("flex min-w-0 flex-1 items-center gap-4", pageScroll && "basis-[calc(38rem*var(--text-scale))]")}>
          {import.meta.env.DEV ? <DevStepBack /> : null}
          <StepTabs current={step} />
        </div>
        <div className="flex min-w-0 max-w-full flex-wrap items-center justify-end gap-3">
          {identity ? (
            <div role="group" aria-label={t.identity.label} className="flex min-w-0 flex-col items-end justify-center gap-1 max-sm:basis-full">
              <span data-readable className="text-right text-base font-medium wrap-anywhere">
                {identity.name}
              </span>
              {camera ? (
                <span className="flex flex-wrap justify-end gap-2">
                  <Badge
                    variant="secondary"
                    data-readable
                    className={cn(
                      "h-auto min-w-0 gap-[0.5em] px-[0.75em] py-[0.25em] text-base whitespace-normal wrap-anywhere",
                      camera.warn && "bg-warning text-warning-foreground",
                    )}
                  >
                    {camera.warn ? (
                      <VideoOff aria-hidden data-icon="inline-start" />
                    ) : (
                      <Video aria-hidden data-icon="inline-start" />
                    )}
                    {camera.label}
                  </Badge>
                </span>
              ) : null}
            </div>
          ) : null}
          <LanguageSwitch />
          <A11ySettingsButton />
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
            width === "form"
              ? "max-w-[calc(35rem*var(--text-scale)+6rem)]"
              : "max-w-[calc(56.25rem*var(--text-scale)+6rem)]",
          )}
        >
          {statusFailed ? (
            <Alert variant="destructive">
              <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
                <span>{t.entryStatusFailed}</span>
                <Button variant="outline" size="exam" onClick={() => void testDayController.retryLoad()}>
                  {t.retryEntryStatus}
                </Button>
              </AlertDescription>
            </Alert>
          ) : null}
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
  if (!available) return null;
  return (
    <Button variant="outline" size="exam" onClick={() => testDayController.chooseAnother(true)}>
      <ArrowLeft aria-hidden data-icon="inline-start" />
      Back (dev)
    </Button>
  );
}
