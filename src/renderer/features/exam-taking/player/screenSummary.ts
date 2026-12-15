import { blockText, joinSpoken } from "@/lib/accessibility/describeElement";
import { toQuestionRanges } from "@/shared/ui/patterns/exam/question-ranges";
import { examPlayer, strings } from "@/strings";

const s = examPlayer.screenSummary;

/** "About 34 minutes left.", the way the clock's own spoken text rounds: up to the next whole minute. */
export function timeLeftLine(remainingMs: number): string {
  if (remainingMs <= 0) return s.timeUp;
  if (remainingMs < 60_000) return s.lessThanAMinute;
  return s.timeLeft(Math.ceil(remainingMs / 60_000));
}

/** Question kinds in exam order with how many of each, as the briefing counts them. */
function typeCounts(titles: readonly string[]) {
  const counts = new Map<string, number>();
  for (const title of titles) counts.set(title, (counts.get(title) ?? 0) + 1);
  return [...counts].map(([title, count]) => ({ title, count }));
}

/**
 * Ctrl+5 on the briefing: the exam, what is in it, the rules, the time left, and the one button that goes on.
 * `questionTitles` are the player's question kinds ("Multiple choice"), in exam order.
 */
export function briefingSummary({ title, questionTitles, remainingMs }: {
  title: string; questionTitles: readonly string[]; remainingMs: number;
}): string {
  const p = strings.exam.player;
  return joinSpoken([
    title,
    p.briefingQuestions(questionTitles.length, typeCounts(questionTitles)),
    p.briefingRules,
    timeLeftLine(remainingMs),
    s.briefingNext(p.startFirstQuestion),
  ]);
}

/**
 * Ctrl+5 on Review: how many are answered, which are not attempted and which are flagged, the time left, and how to go
 * on. `answered` and `flagged` are in exam order, one per question.
 */
export function reviewSummary({ answered, flagged, remainingMs }: {
  answered: readonly boolean[]; flagged: readonly boolean[]; remainingMs: number;
}): string {
  const p = strings.exam.player;
  const numbers = (marks: readonly boolean[], want: boolean) => marks.flatMap((mark, i) => mark === want ? [i + 1] : []);
  return joinSpoken([
    p.reviewHeading,
    p.reviewProgress(numbers(answered, true).length, answered.length),
    p.reviewNotAttempted(toQuestionRanges(numbers(answered, false))),
    p.reviewFlagged(toQuestionRanges(numbers(flagged, true))),
    timeLeftLine(remainingMs),
    s.reviewNext(p.finishAndSubmit),
  ]);
}

/** Marks a line of the receipt that Ctrl+5 reads: a problem to act on, the release check, or what to do next. */
export const SUMMARY_LINE = "data-screen-summary";

/**
 * Ctrl+5 on the receipt: that the exam is submitted, then each line marked with SUMMARY_LINE that is on screen now,
 * in page order. The details (name, room, submitted at) stay for Tab and the heading's read-on.
 */
export function receiptSummary(root: ParentNode): string {
  const r = examPlayer.receipt;
  const lines = [...root.querySelectorAll<HTMLElement>(`[${SUMMARY_LINE}]`)].map(blockText);
  return joinSpoken([r.title, r.confirmed, ...lines]);
}
