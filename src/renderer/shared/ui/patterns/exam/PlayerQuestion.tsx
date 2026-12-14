/* SYNCED FROM learnable-web — do not edit in this repo.
   Edit src/shared/... in learnable-web and run pnpm sync:ui. */
import type { ReactNode } from "react";
import { vi } from "@/shared/strings/vi";
import {
  type Answer,
  type CodeRunResult,
  type PlayerQuestion as PlayerQuestionData,
} from "./assessment-player-types";
import { CodingWorkspace } from "./CodingWorkspace";
import { PlantUmlWorkspace } from "./PlantUmlWorkspace";
import type { PlantUmlRenderer } from "./plantUmlRender";
import { MultipleChoiceQuestion } from "./MultipleChoiceQuestion";
import { MultipleResponseQuestion } from "./MultipleResponseQuestion";
import { TextAreaQuestion } from "./TextAreaQuestion";

export interface PlayerQuestionProps {
  question: PlayerQuestionData;
  /** 1-based position in the assessment. */
  questionNumber: number;
  questionCount: number;
  answer: Answer;
  flagged: boolean;
  onAnswerChange: (value: Answer) => void;
  onReset?: () => void;
  onToggleFlag: () => void;
  className?: string;
  disabled?: boolean;
  /** Coding questions: runs the code against the question's sample tests. */
  onRunCode?: (code: string) => Promise<CodeRunResult>;
  /** Coding questions: the latest run, shown again when the question reopens. */
  lastCodeRun?: CodeRunResult;
  /** Coding questions: a run started on an earlier visit is still going. */
  codeRunPending?: boolean;
  /** PlantUML essays: draws the diagram preview. */
  onRenderPlantUml?: PlantUmlRenderer;
  /** Choice questions: a host control beside the question text. */
  stemAction?: ReactNode;
  /** Choice questions: a host control at the end of each option's row. */
  optionAction?: (optionId: string) => ReactNode;
}

/** Renders the question pattern that matches `question.kind`. */
export function PlayerQuestion({
  question,
  questionNumber,
  questionCount,
  answer,
  flagged,
  onAnswerChange,
  onReset,
  onToggleFlag,
  className,
  disabled = false,
  onRunCode,
  lastCodeRun,
  codeRunPending,
  onRenderPlantUml,
  stemAction,
  optionAction,
}: PlayerQuestionProps) {
  const strings = vi.exam.player;
  const value = typeof answer === "string" ? answer : "";
  const choices = (question.options ?? []).map((option) =>
    typeof option === "string" ? { id: option, text: option } : option,
  );
  const shared = {
    questionNumber,
    questionCount,
    stem: question.prompt,
    stemLang: question.stemLang,
    disabled,
    flagged,
    onToggleFlag,
    onReset,
    className,
  };

  switch (question.kind) {
    case "single":
      return (
        <MultipleChoiceQuestion
          {...shared}
          image={question.image}
          options={choices}
          value={value || null}
          onValueChange={onAnswerChange}
          stemAction={stemAction}
          optionAction={optionAction}
        />
      );
    case "multi": {
      const selected = Array.isArray(answer) ? answer : [];
      return (
        <MultipleResponseQuestion
          {...shared}
          image={question.image}
          imageLayout="above"
          options={choices}
          selectedOptionIds={selected}
          stemAction={stemAction}
          optionAction={optionAction}
          onSelectionChange={(optionId, isSelected) =>
            onAnswerChange(
              isSelected
                ? [...selected, optionId]
                : selected.filter((id) => id !== optionId),
            )
          }
        />
      );
    }
    case "essay":
    case "textarea":
      if (question.kind === "essay" && question.essay?.format === "PlantUml") {
        return (
          <PlantUmlWorkspace
            questionNumber={questionNumber}
            questionCount={questionCount}
            prompt={question.prompt}
            stemLang={question.stemLang}
            image={question.image}
            code={typeof answer === "string" ? answer : undefined}
            onCodeChange={(code) => onAnswerChange(code === "" ? undefined : code)}
            onRender={onRenderPlantUml}
            flagged={flagged}
            onToggleFlag={onToggleFlag}
            disabled={disabled}
            className={className}
          />
        );
      }
      return (
        <TextAreaQuestion
          {...shared}
          value={value}
          rows={question.kind === "essay" ? 14 : 7}
          label={
            question.kind === "essay"
              ? strings.essayLabel
              : strings.responseLabel
          }
          onValueChange={onAnswerChange}
        />
      );
    case "coding":
      return (
        <CodingWorkspace
          questionNumber={questionNumber}
          questionCount={questionCount}
          prompt={question.prompt}
          stemLang={question.stemLang}
          coding={question.coding ?? { language: "c", samples: [] }}
          code={typeof answer === "string" ? answer : undefined}
          onCodeChange={onAnswerChange}
          onRun={onRunCode}
          lastRun={lastCodeRun}
          runPending={codeRunPending}
          flagged={flagged}
          onToggleFlag={onToggleFlag}
          disabled={disabled}
          className={className}
        />
      );
  }
}
