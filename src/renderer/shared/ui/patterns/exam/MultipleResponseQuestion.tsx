/* SYNCED FROM learnable-web — do not edit in this repo.
   Edit src/shared/... in learnable-web and run pnpm sync:ui. */
import { type ReactNode } from "react";
import { Bookmark } from "lucide-react";
import { announce } from "@/shared/a11y/announcer";
import { Button } from "@/shared/ui/primitives/button";
import { Checkbox } from "@/shared/ui/primitives/checkbox";
import { Label } from "@/shared/ui/primitives/label";
import { cn } from "@/shared/ui/cn";
import { vi } from "@/shared/strings/vi";

export interface MultipleResponseOption {
  id: string;
  text: string;
  disabled?: boolean;
}

export interface MultipleResponseQuestionProps {
  /** 1-based question number displayed within the question area. */
  questionNumber: number;
  /** Total questions in the assessment; renders "Question X of Y" when provided. */
  questionCount?: number;
  stem: string;
  stemLang?: string;
  image?: { src: string; alt: string };
  /** `inline` keeps the image beside the stem; `above` gives it a full-width row. */
  imageLayout?: "inline" | "above";
  options: MultipleResponseOption[];
  selectedOptionIds: string[];
  onSelectionChange: (optionId: string, selected: boolean) => void;
  onReset?: () => void;
  flagged?: boolean;
  onToggleFlag?: () => void;
  disabled?: boolean;
  supportingContent?: ReactNode;
  className?: string;
  /** Host control beside the question text, such as a button that plays its recorded audio. */
  stemAction?: ReactNode;
  /**
   * Host control at the end of an option's row, outside the option's label, so using it never
   * ticks the option. Return null for options without one.
   */
  optionAction?: (optionId: string) => ReactNode;
}

/**
 * The question-content pattern for automatically marked multiple-response items.
 * Navigation, save state, timing, and submission stay with the surrounding shell.
 */
export function MultipleResponseQuestion({
  questionNumber,
  questionCount,
  stem,
  stemLang,
  image,
  imageLayout = "inline",
  options,
  selectedOptionIds,
  onSelectionChange,
  onReset,
  flagged = false,
  onToggleFlag,
  disabled = false,
  className,
  stemAction,
  optionAction,
}: MultipleResponseQuestionProps) {
  const questionId = `multiple-response-question-${questionNumber}`;
  const hasSelection = selectedOptionIds.length > 0;

  return (
    <section
      className={cn("flex w-full flex-col gap-6", className)}
    >
      <p
        id={`${questionId}-position`}
        className="text-base font-medium uppercase text-muted-foreground"
      >
        {questionCount
          ? `${vi.exam.questionPosition(questionNumber, questionCount)}.`
          : vi.exam.questionNumber(questionNumber)}
      </p>

      <div className="flex flex-col gap-6">
        {image && imageLayout === "above" ? (
          <img
            src={image.src}
            alt={image.alt}
            className="max-h-80 w-full rounded object-cover"
          />
        ) : null}
        <div
          className={cn(
            "grid gap-6 sm:items-start",
            image &&
              imageLayout === "inline" &&
              "sm:grid-cols-[minmax(0,1fr)_10rem]",
          )}
        >
          <div className="flex min-w-0 items-start gap-2">
            <h2
              id={questionId}
              aria-labelledby={
                questionCount ? `${questionId}-position ${questionId}` : undefined
              }
              lang={stemLang}
              tabIndex={-1}
              className="min-w-0 flex-1 text-lg font-medium leading-snug text-foreground"
            >
              {stem}
            </h2>
            {stemAction}
          </div>
          {image && imageLayout === "inline" ? (
            <img
              src={image.src}
              alt={image.alt}
              className="h-50 w-full rounded object-cover sm:w-40"
            />
          ) : null}
        </div>

        <fieldset disabled={disabled} className="min-w-0">
          <legend className="mb-3 select-text text-base font-normal text-muted-foreground">
            {vi.exam.selectOneOrMore}
          </legend>
          <div className="flex flex-col gap-1">
            {options.map((option) => {
              const optionId = `${questionId}-option-${option.id}`;
              const selected = selectedOptionIds.includes(option.id);
              const optionDisabled = disabled || option.disabled === true;
              const action = optionAction?.(option.id);
              const row = cn(
                "rounded border transition-colors",
                selected
                  ? "border-player-selected-border bg-player-accent-soft"
                  : "border-border-strong bg-background",
                !optionDisabled && !selected && "hover:bg-muted/50",
              );

              const label = (
                <Label
                  key={option.id}
                  htmlFor={optionId}
                  lang={stemLang}
                  className={cn(
                    "relative flex min-h-[54px] w-full cursor-pointer items-center gap-3 p-4",
                    action ? "min-w-0 flex-1" : row,
                    optionDisabled && "cursor-not-allowed opacity-50",
                  )}
                >
                  <Checkbox
                    id={optionId}
                    lang={stemLang}
                    checked={selected}
                    disabled={optionDisabled}
                    className={cn(
                      "size-[calc(1rem*var(--text-scale))] shrink-0",
                      selected &&
                        "data-checked:border-player-accent data-checked:bg-player-accent data-checked:text-player-accent-foreground",
                    )}
                    onCheckedChange={(checked) => {
                      const nextSelected = checked === true;
                      onSelectionChange(option.id, nextSelected);
                    }}
                  />
                  <p
                    className={cn(
                      "min-w-0 flex-1 select-text break-words text-base leading-snug text-foreground",
                      selected ? "font-medium" : "font-normal",
                    )}
                  >
                    {option.text}
                  </p>
                </Label>
              );
              return action ? (
                <div key={option.id} className={cn("flex items-center pr-2", row)}>
                  {label}
                  {action}
                </div>
              ) : (
                label
              );
            })}
          </div>
        </fieldset>
      </div>

      <div className="flex flex-wrap items-center gap-3 pt-1">
        {onToggleFlag ? (
          <Button
            type="button"
            variant="question-action"
            size="exam"
            aria-pressed={flagged}
            onClick={onToggleFlag}
          >
            <Bookmark
              aria-hidden
              className={cn(
                "size-[calc(1rem*var(--text-scale))]",
                flagged && "fill-current",
              )}
            />
            <span>{vi.exam.flagQuestion}</span>
          </Button>
        ) : null}
        <Button
          type="button"
          variant="question-action"
          size="exam"
          disabled={disabled || !onReset || !hasSelection}
          onClick={() => {
            onReset?.();
            announce(vi.announce.answerCleared);
          }}
        >
          {vi.exam.resetAnswer}
        </Button>
      </div>
    </section>
  );
}
