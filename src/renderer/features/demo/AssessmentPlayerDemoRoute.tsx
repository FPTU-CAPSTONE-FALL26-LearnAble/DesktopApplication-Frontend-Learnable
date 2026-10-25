import { useState } from "react";
import { useRouteAnnouncer } from "@/shared/a11y/useRouteAnnouncer";
import { AssessmentPlayer } from "@/shared/ui/patterns/exam/AssessmentPlayer";
import type { Answers } from "@/shared/ui/patterns/exam/assessment-player-types";
import {
  assessmentPlayerCandidate,
  assessmentPlayerQuestions,
  assessmentPlayerTitle,
} from "@/features/demo/data/assessmentPlayer";

/** Mock exam opened from the home demo cards; same player as web /demo/assessment-player. */
export function AssessmentPlayerDemoRoute() {
  const [answers, setAnswers] = useState<Answers>({});
  const [flagged, setFlagged] = useState<string[]>([]);

  useRouteAnnouncer(
    `${assessmentPlayerTitle} - LearnAble Assessment`,
    assessmentPlayerTitle,
  );

  return (
    <AssessmentPlayer
      title={assessmentPlayerTitle}
      candidate={assessmentPlayerCandidate}
      questions={assessmentPlayerQuestions}
      answers={answers}
      flagged={flagged}
      selectedSetting="contrast"
      onAnswerChange={(questionId, value) =>
        setAnswers((previous) => ({ ...previous, [questionId]: value }))
      }
      onToggleFlag={(questionId) =>
        setFlagged((items) =>
          items.includes(questionId)
            ? items.filter((id) => id !== questionId)
            : [...items, questionId],
        )
      }
      onStartOver={() => {
        setAnswers({});
        setFlagged([]);
      }}
    />
  );
}
