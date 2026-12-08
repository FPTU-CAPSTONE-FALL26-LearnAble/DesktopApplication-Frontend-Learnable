/* SYNCED FROM learnable-web — do not edit in this repo.
   Edit src/shared/... in learnable-web and run pnpm sync:ui. */
import { Button } from "@/shared/ui/primitives/button";
import { TabsList, TabsTrigger } from "@/shared/ui/primitives/tabs";
import { vi } from "@/shared/strings/vi";
import type { PlayerFilter, PlayerView } from "./assessment-player-types";
import { toQuestionRanges } from "./question-ranges";

export interface AssessmentPlayerOverviewProps {
  /** Assessment name shown above the contents table. */
  title: string;
  entryDescription?: string;
  answeredCount: number;
  flaggedCount: number;
  questionCount: number;
  /** 1-based numbers, for the review summary. */
  unattemptedNumbers?: number[];
  flaggedNumbers?: number[];
  view: PlayerView;
  onFinishAndSubmit?: () => void;
  interactionLocked?: boolean;
}

const filters: PlayerFilter[] = ["all", "unanswered", "flagged"];

/**
 * The contents title and filter tabs, or the review heading with its summary.
 * Review has no tabs: it lists every group under its own heading instead, and
 * the summary says in sentences which questions are left ("Not attempted:
 * questions 3, 7 and 15 to 22."), read with the heading when it takes focus.
 * Must render inside the player's `Tabs` root, which owns the filter value.
 */
export function AssessmentPlayerOverview({
  title,
  entryDescription,
  answeredCount,
  flaggedCount,
  questionCount,
  unattemptedNumbers = [],
  flaggedNumbers = [],
  view,
  onFinishAndSubmit,
  interactionLocked = false,
}: AssessmentPlayerOverviewProps) {
  const strings = vi.exam.player;
  const unattemptedCount = questionCount - answeredCount;
  const counts: Record<PlayerFilter, number> = {
    all: questionCount,
    unanswered: unattemptedCount,
    flagged: flaggedCount,
  };
  const labels: Record<PlayerFilter, string> = {
    all: strings.filterAll,
    unanswered: strings.filterUnanswered,
    flagged: strings.filterFlagged,
  };

  return (
    <div className="w-full">
      <div className="flex items-center justify-between gap-6 pb-5">
        {view === "review" ? (
          <>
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
                  {strings.reviewNotAttempted(
                    toQuestionRanges(unattemptedNumbers),
                  )}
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
          </>
        ) : (
          <>
            <h2
              id="contents-heading"
              aria-describedby={
                entryDescription ? "player-entry-description" : undefined
              }
              tabIndex={-1}
              className="text-xl font-semibold text-foreground"
            >
              {title}
            </h2>
            {entryDescription ? (
              <p id="player-entry-description" className="sr-only">
                {entryDescription}
              </p>
            ) : null}
          </>
        )}
      </div>
      {view === "review" ? null : (
      <TabsList
        aria-label={strings.filterQuestions}
        variant="line"
        className="group-data-horizontal/tabs:h-auto w-full !justify-start gap-6 border-b border-border p-0"
      >
        {filters.map((name) => (
          <TabsTrigger
            key={name}
            value={name}
            className="will-change-transform !flex-none rounded-none px-0 pb-3 pt-2 text-base font-normal text-muted-foreground data-[state=active]:font-semibold data-[state=active]:text-foreground data-[state=active]:shadow-none group-data-horizontal/tabs:after:h-0.5 group-data-horizontal/tabs:after:bg-player-accent"
          >
            {labels[name]}{" "}
            <span className="will-change-transform">({counts[name]})</span>
          </TabsTrigger>
        ))}
      </TabsList>
      )}
    </div>
  );
}
