/* SYNCED FROM learnable-web — do not edit in this repo.
   Edit src/shared/... in learnable-web and run pnpm sync:ui. */
import { Button } from "@/shared/ui/primitives/button";
import { vi } from "@/shared/strings/vi";
import type { PlayerView } from "./assessment-player-types";
import { toQuestionRanges } from "./question-ranges";

export interface AssessmentPlayerOverviewProps {
  /** Assessment name, the briefing's heading. */
  title: string;
  /** Host context for the first briefing only, such as the time left and where the controls are listed. */
  entryDescription?: string;
  answeredCount: number;
  questionCount: number;
  /** Question types in exam order with how many of each, for the briefing. */
  questionTypes?: { title: string; count: number }[];
  /** 1-based numbers, for the review summary. */
  unattemptedNumbers?: number[];
  flaggedNumbers?: number[];
  view: PlayerView;
  onFinishAndSubmit?: () => void;
  interactionLocked?: boolean;
}

/**
 * The top of the contents and review screens. Both are written as sentences
 * that the heading points to with aria-describedby, so a screen reader reads
 * them the moment the heading takes focus.
 *
 * Contents is a short briefing — how many questions and of which kinds, the
 * host's entry note, how flags and answers work. The player puts the shared
 * scenario, if any, and the one button into question 1 below it; moving
 * between questions is the side panel's and review's job.
 * Review says which questions are left ("Not attempted: questions 3, 7 and
 * 15 to 22.") above the grouped list.
 */
export function AssessmentPlayerOverview({
  title,
  entryDescription,
  answeredCount,
  questionCount,
  questionTypes = [],
  unattemptedNumbers = [],
  flaggedNumbers = [],
  view,
  onFinishAndSubmit,
  interactionLocked = false,
}: AssessmentPlayerOverviewProps) {
  const strings = vi.exam.player;

  if (view !== "review") {
    return (
      <div className="w-full">
        <h2
          id="contents-heading"
          aria-describedby="exam-briefing"
          tabIndex={-1}
          className="text-xl font-semibold text-foreground"
        >
          {title}
        </h2>
        <div
          id="exam-briefing"
          className="mt-3 flex max-w-prose flex-col gap-2 text-base text-muted-foreground"
        >
          <p className="font-semibold text-foreground">
            {strings.briefingQuestions(questionCount, questionTypes)}
          </p>
          {entryDescription ? <p>{entryDescription}</p> : null}
          <p>{strings.briefingRules}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex w-full items-center justify-between gap-6 pb-5">
      <div className="min-w-0">
        <h2
          id="review-heading"
          aria-describedby="review-summary"
          tabIndex={-1}
          className="text-xl font-semibold text-foreground"
        >
          {strings.reviewHeading}
        </h2>
        <div
          id="review-summary"
          className="mt-2 flex flex-col gap-1 text-base text-muted-foreground"
        >
          <p className="font-semibold text-foreground">
            {strings.reviewProgress(answeredCount, questionCount)}
          </p>
          <p>
            {strings.reviewNotAttempted(toQuestionRanges(unattemptedNumbers))}
          </p>
          <p>{strings.reviewFlagged(toQuestionRanges(flaggedNumbers))}</p>
        </div>
      </div>
      {onFinishAndSubmit ? (
        <Button
          size="xl"
          disabled={interactionLocked}
          className="shrink-0 rounded bg-player-accent font-semibold text-player-accent-foreground hover:bg-player-accent/90"
          onClick={onFinishAndSubmit}
        >
          {strings.finishAndSubmit}
        </Button>
      ) : null}
    </div>
  );
}
