/* SYNCED FROM learnable-web — do not edit in this repo.
   Edit src/shared/... in learnable-web and run pnpm sync:ui. */
import { Check } from "lucide-react";
import { Button } from "@/shared/ui/primitives/button";
import { cn } from "@/shared/ui/cn";
import { vi } from "@/shared/strings/vi";
import type { ContrastTheme } from "@/shared/a11y/contrastTheme";
import { handleRadioGroupKeyDown } from "./radio-group-keys";

/** The player offers the same four themes as the student's account settings. */
export type ContrastOption = ContrastTheme;

export interface AssessmentPlayerContrastOptionsProps {
  value: ContrastOption;
  onChange?: (contrast: ContrastOption) => void;
}

function ContrastPreview({
  bgClass,
  lineClass,
}: {
  bgClass: string;
  lineClass: string;
}) {
  return (
    <span
      aria-hidden
      className={cn(
        "inline-flex h-7 w-11 shrink-0 overflow-hidden rounded-[2px] border shadow-xs",
        bgClass,
      )}
    >
      <svg viewBox="0 0 44 28" className="size-full">
        <rect x="6" y="6" width="14" height="2" rx="1" className={lineClass} />
        <rect x="6" y="11" width="32" height="2" rx="1" className={lineClass} />
        <rect x="6" y="16" width="32" height="2" rx="1" className={lineClass} />
        <rect x="6" y="21" width="32" height="2" rx="1" className={lineClass} />
      </svg>
    </span>
  );
}

/** Contrast theme selector shown inside the assessment player options overlay. */
export function AssessmentPlayerContrastOptions({
  value,
  onChange,
}: AssessmentPlayerContrastOptionsProps) {
  const strings = vi.exam.player;
  const themes = vi.a11ySettings.themes;
  const contrastOptions = [
    {
      id: "default",
      label: themes.default.name,
      bgClass: "border-border bg-white",
      lineClass: "fill-slate-900",
    },
    {
      id: "dark",
      label: themes.dark.name,
      bgClass: "border-border bg-slate-950",
      lineClass: "fill-slate-50",
    },
    {
      id: "yellow",
      label: themes.yellow.name,
      bgClass: "border-border bg-black",
      lineClass: "fill-yellow-300",
    },
    {
      id: "white",
      label: themes.white.name,
      bgClass: "border-black bg-white",
      lineClass: "fill-black",
    },
  ] as const satisfies readonly { id: ContrastOption; label: string; bgClass: string; lineClass: string }[];

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-4 font-sans">
      <div
        role="radiogroup"
        aria-label={strings.contrast}
        className="divide-y divide-border overflow-hidden rounded border border-border bg-background"
      >
        {contrastOptions.map((option) => {
          const selected = value === option.id;
          return (
            <Button
              key={option.id}
              type="button"
              role="radio"
              aria-checked={selected}
              tabIndex={selected ? 0 : -1}
              onKeyDown={(event) =>
                handleRadioGroupKeyDown(
                  event,
                  contrastOptions.map((item) => item.id),
                  value,
                  onChange,
                )
              }
              variant="option"
              size="row"
              className="w-full"
              onClick={() => onChange?.(option.id)}
            >
              <span className="flex items-center gap-4">
                <span className="flex size-[calc(1.25rem*var(--text-scale))] shrink-0 items-center justify-center">
                  {selected ? (
                    <Check
                      aria-hidden
                      className="size-[calc(1.25rem*var(--text-scale))]"
                    />
                  ) : null}
                </span>
                {option.label}
              </span>
              <ContrastPreview
                bgClass={option.bgClass}
                lineClass={option.lineClass}
              />
            </Button>
          );
        })}
      </div>
    </div>
  );
}
