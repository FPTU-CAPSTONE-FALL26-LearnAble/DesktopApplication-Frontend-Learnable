/* SYNCED FROM learnable-web — do not edit in this repo.
   Edit src/shared/... in learnable-web and run pnpm sync:ui. */
import { Check } from "lucide-react";
import { Button } from "@/shared/ui/primitives/button";
import { vi } from "@/shared/strings/vi";
import type { ContrastTheme } from "@/shared/a11y/contrastTheme";
import { handleRadioGroupKeyDown } from "./radio-group-keys";

/** The player offers the same four themes as the student's account settings. */
export type ContrastOption = ContrastTheme;

export interface AssessmentPlayerContrastOptionsProps {
  value: ContrastOption;
  onChange?: (contrast: ContrastOption) => void;
}

/** `data-contrast` gives the swatch that theme's own tokens, so it always matches the theme. */
function ContrastPreview({ theme }: { theme: ContrastOption }) {
  return (
    <span
      aria-hidden
      data-contrast={theme}
      className="inline-flex h-7 w-11 shrink-0 overflow-hidden rounded-[2px] border border-border bg-background shadow-xs"
    >
      <svg viewBox="0 0 44 28" className="size-full">
        <rect x="6" y="6" width="14" height="2" rx="1" className="fill-foreground" />
        <rect x="6" y="11" width="32" height="2" rx="1" className="fill-foreground" />
        <rect x="6" y="16" width="32" height="2" rx="1" className="fill-foreground" />
        <rect x="6" y="21" width="32" height="2" rx="1" className="fill-foreground" />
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
    { id: "default", label: themes.default.name },
    { id: "dark", label: themes.dark.name },
    { id: "yellow", label: themes.yellow.name },
    { id: "white", label: themes.white.name },
  ] as const satisfies readonly { id: ContrastOption; label: string }[];

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-4 font-sans">
      <div
        role="radiogroup"
        aria-label={strings.contrast}
        className="divide-y divide-border rounded border border-border bg-background"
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
              <ContrastPreview theme={option.id} />
            </Button>
          );
        })}
      </div>
    </div>
  );
}
