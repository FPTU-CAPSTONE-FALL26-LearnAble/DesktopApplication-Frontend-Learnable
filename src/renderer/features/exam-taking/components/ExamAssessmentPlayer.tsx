import { useState } from "react";
import type { ExamQuestion } from "@shared/domain/exam";
import { AssessmentPlayer, type AssessmentPlayerProps } from "@/shared/ui/patterns/exam/AssessmentPlayer";
import {
  adaptExamAnswers,
  adaptExamQuestions,
  ExamPlayerDataError,
  toExamAnswer,
} from "../adapters/assessmentPlayer";

type Props = Omit<AssessmentPlayerProps, "questions" | "answers" | "onAnswerChange" | "onStartOver" | "canClearAnswer"> & {
  questions: ExamQuestion[];
  answers: Record<string, string>;
  onAnswerChange: (questionId: string, optionId: string) => void;
  /** Offered only by a host that can durably save an empty selection; without it, clearing stays unavailable. */
  onClearAnswer?: (questionId: string) => void;
};

/** Validated presentation boundary between the live attempt and shared player. */
export function ExamAssessmentPlayer({ questions, answers, onAnswerChange, onClearAnswer, ...props }: Props) {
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
      if (value === undefined && onClearAnswer && questions.some(q => q.id === questionId)) {
        onClearAnswer(questionId);
        return;
      }
      let answer;
      try {
        answer = toExamAnswer(questions, questionId, value);
      } catch (cause) {
        if (!(cause instanceof ExamPlayerDataError)) throw cause;
        setEventError(cause);
        return;
      }
      onAnswerChange(answer.questionId, answer.optionId);
    }}
  />;
}
