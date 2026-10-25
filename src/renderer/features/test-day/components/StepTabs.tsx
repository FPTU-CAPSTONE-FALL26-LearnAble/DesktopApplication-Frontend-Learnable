import { CalendarCheck, Check, CirclePlay, LogIn, UserCheck, Video } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/shared/ui/cn";
import { testDay as t } from "../strings";

export type TestDayStep = "signIn" | "confirmExam" | "checkIn" | "devices" | "start";

export const STEP_ORDER: readonly TestDayStep[] = [
  "signIn",
  "confirmExam",
  "checkIn",
  "devices",
  "start",
];

const icons: Record<TestDayStep, LucideIcon> = {
  signIn: LogIn,
  confirmExam: CalendarCheck,
  checkIn: UserCheck,
  devices: Video,
  start: CirclePlay,
};

/**
 * Thanh tab kiểu Inspera (style B): bước đã qua — gạch chân tối + dấu ✓ (đọc
 * "done"); bước hiện tại — nền cam nhạt, gạch cam, aria-current="step"; bước
 * chưa tới — nền xám. Không bấm được: đổi bước chỉ do luồng quyết định (BR-11).
 */
export function StepTabs({ current }: { current: TestDayStep }) {
  const currentIndex = STEP_ORDER.indexOf(current);

  return (
    <nav aria-label={t.stepsLabel} className="flex min-w-0">
      <ol className="m-0 flex list-none flex-wrap p-0 pl-2">
        {STEP_ORDER.map((step, index) => {
          const Icon = icons[step];
          const done = index < currentIndex;
          const isCurrent = index === currentIndex;
          return (
            <li
              key={step}
              aria-current={isCurrent ? "step" : undefined}
              className={cn(
                "flex w-37 flex-col items-center justify-center gap-2 border-b-4 px-2 pt-4 pb-3",
                done && "border-foreground",
                isCurrent && "border-primary bg-brand-50 text-brand-700",
                !done && !isCurrent && "border-transparent bg-secondary text-muted-foreground",
              )}
            >
              <span aria-hidden className="relative flex">
                <Icon className="size-7.5" strokeWidth={isCurrent ? 2 : 1.75} />
                {done ? (
                  <span className="absolute -right-2.5 -bottom-1.5 flex size-4.5 items-center justify-center rounded-full bg-success text-success-foreground">
                    <Check className="size-3" strokeWidth={4} />
                  </span>
                ) : null}
              </span>
              <span className={cn("text-base", isCurrent ? "font-bold" : "font-medium")}>
                {t.steps[step]}
                {done ? <span className="sr-only">, {t.stepDone}</span> : null}
              </span>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
