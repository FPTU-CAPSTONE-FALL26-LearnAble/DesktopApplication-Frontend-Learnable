import type { ExamQuestion } from "@shared/domain/exam";
import type { AttemptSnapshot } from "@shared/domain/attempt";
import { rulesFor } from "../question-types/rules";

/**
 * The question types this paper has that the player cannot answer. Single choice, multiple response, Essay and C Coding
 * are answerable. A Coding question in another language blocks the whole paper.
 */
export function unsupportedQuestionTypes(snapshot: AttemptSnapshot): string[] {
  const unsupported = snapshot.questions.filter(q => !rulesFor(q).supported(q));
  return [...new Set(unsupported.map(q => q.questionType))];
}

/**
 * The attempt's questions in paper order, as the player shows them. Call it only on a paper with no unsupported
 * questions: nothing is filtered or coerced here.
 */
export function toExamQuestions(snapshot: AttemptSnapshot): ExamQuestion[] {
  return [...snapshot.questions].sort((a, b) => a.position - b.position).map(q => rulesFor(q).toExamQuestion(q));
}

/**
 * The later of the attempt's own deadline and the lockdown's authoritative one. The client never shortens a deadline
 * and never adds time of its own.
 */
export function effectiveDeadline(attemptDeadlineAt: string, authoritativeDeadline?: number): string {
  return authoritativeDeadline !== undefined && authoritativeDeadline > Date.parse(attemptDeadlineAt)
    ? new Date(authoritativeDeadline).toISOString()
    : attemptDeadlineAt;
}
