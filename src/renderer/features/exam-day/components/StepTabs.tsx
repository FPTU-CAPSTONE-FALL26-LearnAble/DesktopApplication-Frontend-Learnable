import { Check } from "lucide-react";
import { cn } from "@/shared/ui/cn";
import { testDay as t } from "@/strings";
import "./stepper.css";

export type TestDayStep =
  "signIn" | "confirmExam" | "checkIn" | "devices" | "start";

export const STEP_ORDER: readonly TestDayStep[] = [
  "signIn",
  "confirmExam",
  "checkIn",
  "devices",
  "start",
];

/**
 * Passive exam preparation progress. Earlier stages are read as done;
 * only the exam-day flow can change the current stage (BR-11).
 */
export function StepTabs({ current }: { current: TestDayStep }) {
  const currentIndex = STEP_ORDER.indexOf(current);

  return (
    <nav aria-label={t.stepsLabel} className="exam-stepper">
      <ol className="exam-stepper__steps">
        {STEP_ORDER.map((step, index) => {
          const done = index < currentIndex;
          const isCurrent = index === currentIndex;
          return (
            <li
              key={step}
              aria-current={isCurrent ? "step" : undefined}
              className={cn(
                "exam-stepper__step text-base",
                done && "exam-stepper__step--done",
                isCurrent && "exam-stepper__step--current",
              )}
            >
              <span aria-hidden className="exam-stepper__marker">
                {done ? (
                  <Check className="size-[1.25em]" strokeWidth={3.5} />
                ) : index + 1}
              </span>
              <span
                className={cn(
                  "exam-stepper__label text-base",
                  isCurrent ? "font-semibold text-foreground" : "font-normal text-muted-foreground",
                )}
              >
                <span className="sr-only">{t.stepOf(index + 1, STEP_ORDER.length)} </span>
                {t.steps[step]}
                {done ? <span className="sr-only">, {t.stepDone}</span> : null}
                {isCurrent ? <span className="sr-only">, {t.stepCurrent}</span> : null}
              </span>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
