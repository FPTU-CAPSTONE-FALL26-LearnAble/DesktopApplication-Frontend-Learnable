/* SYNCED FROM learnable-web — do not edit in this repo.
   Edit src/shared/... in learnable-web and run pnpm sync:ui. */
import { ChevronRight, Flag } from "lucide-react";
import { cn } from "@/shared/ui/cn";
import { vi } from "@/shared/strings/vi";
import {
  answerState,
  type Answers,
  type PlayerQuestion,
} from "./assessment-player-types";

export interface QuestionReviewListProps {
  questions: PlayerQuestion[];
  answers: Answers;
  flagged: string[];
  onOpenQuestion: (index: number) => void;
}

interface Group {
  id: string;
  label: string;
  empty: string;
  items: number[];
}

/**
 * The review screen's questions as lists under headings — Not attempted,
 * Flagged, Answered — in place of a table. A screen reader user jumps between
 * groups with H, hears "list, 38 items", and each button says its whole row:
 * "Question 3, Multiple choice, Not attempted, Flagged". A flagged question is
 * listed under Flagged and under its answer status.
 *
 * Each button carries `data-review-question` so the player can put focus back
 * on it when the student returns from that question.
 */
export function QuestionReviewList({
  questions,
  answers,
  flagged,
  onOpenQuestion,
}: QuestionReviewListProps) {
  const strings = vi.exam.player;
  const indexes = questions.map((_, index) => index);
  const isAnswered = (index: number) =>
    answerState(answers[questions[index].id]);
  const isFlagged = (index: number) => flagged.includes(questions[index].id);

  const groups: Group[] = [
    {
      id: "review-group-unattempted",
      label: strings.filterUnanswered,
      empty: strings.reviewNoneNotAttempted,
      items: indexes.filter((index) => !isAnswered(index)),
    },
    {
      id: "review-group-flagged",
      label: strings.filterFlagged,
      empty: strings.reviewNoneFlagged,
      items: indexes.filter(isFlagged),
    },
    {
      id: "review-group-answered",
      label: strings.answered,
      empty: strings.reviewNoneAnswered,
      items: indexes.filter(isAnswered),
    },
  ];

  return (
    <div className="mt-6 flex flex-col gap-8">
      {groups.map((group) => (
        <section key={group.id} aria-labelledby={group.id}>
          <h3
            id={group.id}
            className="mb-3 text-lg font-semibold text-foreground"
          >
            {strings.reviewGroupHeading(group.label, group.items.length)}
          </h3>
          {group.items.length === 0 ? (
            <p className="rounded border border-dashed border-border px-5 py-4 text-base text-muted-foreground">
              {group.empty}
            </p>
          ) : (
            <ul className="overflow-hidden rounded border border-border bg-background">
              {group.items.map((index) => (
                <li
                  key={questions[index].id}
                  className="border-b border-border/60 last:border-b-0"
                >
                  <ReviewItem
                    question={questions[index]}
                    number={index + 1}
                    answered={isAnswered(index)}
                    flagged={isFlagged(index)}
                    onOpen={() => onOpenQuestion(index)}
                  />
                </li>
              ))}
            </ul>
          )}
        </section>
      ))}
    </div>
  );
}

function ReviewItem({
  question,
  number,
  answered,
  flagged,
  onOpen,
}: {
  question: PlayerQuestion;
  number: number;
  answered: boolean;
  flagged: boolean;
  onOpen: () => void;
}) {
  const strings = vi.exam.player;
  return (
    <button
      type="button"
      data-review-question={question.id}
      // One spoken sentence with pauses; it starts with the visible
      // "Question 3" so voice control can still target it (WCAG 2.5.3).
      aria-label={strings.reviewItemLabel(
        number,
        question.title,
        answered,
        flagged,
      )}
      onClick={onOpen}
      className="grid min-h-12 w-full grid-cols-[7rem_1fr_auto_auto] items-center gap-4 px-5 py-2.5 text-left text-base transition-colors hover:bg-muted/30 focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-ring focus-visible:outline-solid"
    >
      <span className="font-semibold text-foreground">
        {strings.questionNumber(number)}
      </span>
      <span className="text-foreground">
        {question.title}
      </span>
      <span className="flex items-center gap-2">
        <span
          className={cn(
            "inline-flex items-center rounded border px-2.5 py-0.5 text-sm font-semibold",
            answered
              ? "border-player-accent-soft-border bg-player-accent-soft text-player-accent-soft-foreground"
              : "border-player-neutral-badge-border bg-player-neutral-badge text-player-neutral-badge-foreground",
          )}
        >
          {answered ? strings.answered : strings.filterUnanswered}
        </span>
        {flagged ? (
          <>
            <span className="inline-flex items-center gap-1 rounded border border-player-flag-border bg-player-flag px-2.5 py-0.5 text-sm font-semibold text-player-flag-foreground">
              <Flag aria-hidden className="size-3.5" />
              {strings.filterFlagged}
            </span>
          </>
        ) : null}
      </span>
      <ChevronRight aria-hidden className="size-5 text-muted-foreground" />
    </button>
  );
}
