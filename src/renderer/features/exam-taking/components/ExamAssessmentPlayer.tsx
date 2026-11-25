import { useState } from "react";
import type { ExamQuestion } from "@shared/domain/exam";
import { announce } from "@/shared/a11y/announcer";
import { examPlayerStrings } from "../strings";
import { playerRulesFor } from "../question-types/player";
import { AssessmentPlayer, type AssessmentPlayerProps } from "@/shared/ui/patterns/exam/AssessmentPlayer";
import {
  adaptExamAnswers,
  adaptExamQuestions,
  ExamPlayerDataError,
  toExamAnswer,
} from "../adapters/assessmentPlayer";

type Props = Omit<AssessmentPlayerProps, "questions" | "answers" | "onAnswerChange" | "onStartOver" | "canClearAnswer"> & {
  questions: ExamQuestion[];
  answers: Record<string, string | string[]>;
  onAnswerChange: (questionId: string, optionId: string) => void;
  /** Offered only by a host that can durably save a multiple-response selection; without it, such a change is refused. */
  onSelectionChange?: (questionId: string, optionIds: string[]) => void;
  /** Offered only by a host that can durably save an empty selection; without it, clearing stays unavailable. */
  onClearAnswer?: (questionId: string) => void;
  /**
   * Offered only by a host that can durably save a Coding answer. `undefined` is a program left empty or as the starter
   * code: an unanswered question. Without it, a code change is refused.
   */
  onCodeChange?: (questionId: string, code: string | undefined) => void;
  /**
   * Offered only by a host that can durably save an Essay answer, exactly as typed; `""` leaves it unanswered. Without
   * it, an essay change is refused.
   */
  onTextChange?: (questionId: string, text: string) => void;
};

/** Validated presentation boundary between the live attempt and shared player. */
export function ExamAssessmentPlayer({ questions, answers, onAnswerChange, onSelectionChange, onClearAnswer, onCodeChange, onTextChange, ...props }: Props) {
  const [eventError, setEventError] = useState<ExamPlayerDataError | null>(null);
  let playerQuestions;
  let playerAnswers;
  let error = eventError;
  try {
    playerQuestions = adaptExamQuestions(questions);
    playerAnswers = adaptExamAnswers(questions, answers);
  } catch (cause) {
    if (!(cause instanceof ExamPlayerDataError)) throw cause;
    error = cause;
  }

  if (error || !playerQuestions || !playerAnswers) {
    return <main id="main" className="p-6">
      <h1>{props.title}</h1>
      <p role="alert">{error?.message}</p>
    </main>;
  }

  return <AssessmentPlayer
    {...props}
    canClearAnswer={Boolean(onClearAnswer)}
    onStartOver={undefined}
    questions={playerQuestions}
    answers={playerAnswers}
    onAnswerChange={(questionId, value) => {
      const typed = questions.find(q => q.id === questionId);
      const typedAs = typed ? playerRulesFor(typed).typed : null;
      if (onCodeChange && typedAs === "code" && (value === undefined || typeof value === "string")) {
        onCodeChange(questionId, value);
        return;
      }
      if (onTextChange && typedAs === "text" && (value === undefined || typeof value === "string")) {
        onTextChange(questionId, value ?? "");
        return;
      }
      if (value === undefined && onClearAnswer && questions.some(q => q.id === questionId)) {
        onClearAnswer(questionId);
        return;
      }
      let answer;
      try {
        answer = toExamAnswer(questions, questionId, value);
        if (("optionIds" in answer && !onSelectionChange) || "code" in answer || "text" in answer) throw new ExamPlayerDataError("answer");
      } catch (cause) {
        if (!(cause instanceof ExamPlayerDataError)) throw cause;
        setEventError(cause);
        return;
      }
      if ("optionIds" in answer) {
        onSelectionChange?.(answer.questionId, answer.optionIds);
        // The synced pattern's legend says several options may be chosen; this says how many now are.
        announce(examPlayerStrings.selectedCount(answer.optionIds.length));
      } else if ("optionId" in answer) onAnswerChange(answer.questionId, answer.optionId);
    }}
  />;
}
