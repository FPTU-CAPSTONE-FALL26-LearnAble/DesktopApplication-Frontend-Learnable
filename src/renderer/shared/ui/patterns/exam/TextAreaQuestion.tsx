/* SYNCED FROM learnable-web — do not edit in this repo.
   Edit src/shared/... in learnable-web and run pnpm sync:ui. */
import { Textarea } from "@/shared/ui/primitives/textarea";
import { Label } from "@/shared/ui/primitives/label";
import { vi } from "@/shared/strings/vi";
import { QuestionFrame, type QuestionFrameProps } from "./QuestionFrame";

export interface TextAreaQuestionProps extends Omit<QuestionFrameProps, "children" | "hasAnswer"> {
  value: string;
  onValueChange: (value: string) => void;
  rows?: number;
  label?: string;
  disabled?: boolean;
}

export function TextAreaQuestion({
  questionNumber,
  questionCount,
  stemLang,
  stem,
  value,
  onValueChange,
  onReset,
  flagged,
  onToggleFlag,
  rows = 8,
  label = vi.exam.player.responseLabel,
  disabled = false,
  className,
}: TextAreaQuestionProps) {
  const inputId = `textarea-answer-${questionNumber}`;
  const wordCountId = `${inputId}-words`;
  const words = value.trim() ? value.trim().split(/\s+/).length : 0;

  return (
    <QuestionFrame
      questionNumber={questionNumber}
      questionCount={questionCount}
      stemLang={stemLang}
      stem={stem}
      hasAnswer={value.trim().length > 0}
      onReset={disabled ? undefined : onReset}
      flagged={flagged}
      onToggleFlag={onToggleFlag}
      className={className}
    >
      <div className="space-y-2">
        <Label htmlFor={inputId} size="exam">
          {label}
        </Label>
        <Textarea
          id={inputId}
          lang={stemLang}
          value={value}
          rows={rows}
          disabled={disabled}
          aria-describedby={wordCountId}
          onChange={(event) => onValueChange(event.target.value)}
          size="exam"
          className="resize-y"
        />
        <p id={wordCountId} className="text-right text-base tabular-nums text-muted-foreground">
          {vi.exam.player.wordCount(words)}
        </p>
      </div>
    </QuestionFrame>
  );
}
