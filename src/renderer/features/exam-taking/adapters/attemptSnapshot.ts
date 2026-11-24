import type { ExamQuestion } from "@shared/domain/exam";
import type { AttemptSnapshot } from "@shared/domain/attempt";
import { examPlayerStrings } from "../strings";

type SnapshotQuestion = AttemptSnapshot["questions"][number];
type SnapshotCoding = NonNullable<SnapshotQuestion["coding"]>;

/**
 * The question types this paper has that the player cannot answer. Single choice, multiple response, Essay and C Coding
 * are answerable. A Coding question in another language blocks the whole paper.
 */
export function unsupportedQuestionTypes(snapshot: AttemptSnapshot): string[] {
  const unsupported = snapshot.questions.filter(q => q.questionType === "Coding" && !isC(q));
  return [...new Set(unsupported.map(q => q.questionType))];
}

/**
 * The attempt's questions in paper order, as the player shows them. Call it only on a paper with no unsupported
 * questions: nothing is filtered or coerced here.
 */
export function toExamQuestions(snapshot: AttemptSnapshot): ExamQuestion[] {
  return [...snapshot.questions].sort((a, b) => a.position - b.position).map(toExamQuestion);
}

function toExamQuestion(q: SnapshotQuestion): ExamQuestion {
  if (q.coding) {
    return {
      id: q.attemptQuestionId,
      kind: "coding",
      stem: codingStatement(q.content, q.coding),
      options: [],
      coding: {
        samples: q.coding.examples.map(e => ({ input: e.input, output: e.expectedOutput })),
        starterCode: q.coding.starterCode,
      },
    };
  }
  if (q.questionType === "Essay") {
    return {
      id: q.attemptQuestionId,
      kind: "essay",
      stem: q.content,
      options: [],
      essay: { format: q.answerFormat ?? "Text", maxWords: q.maxWords },
    };
  }
  return {
    id: q.attemptQuestionId,
    kind: q.questionType === "Multiple" ? "multiple" : "single",
    stem: q.content,
    options: [...q.options].sort((a, b) => a.position - b.position).map(o => ({ id: o.optionId, letter: o.label, text: o.content })),
  };
}

/** The player edits C only: the runtime the editor opens in must be a C one. */
function isC(question: SnapshotQuestion) {
  return question.coding?.languageCode.startsWith("c-") ?? false;
}

/** The problem text, then its Input, Output and Constraints, and the run limits, as limited Markdown. */
function codingStatement(content: string, coding: SnapshotCoding) {
  const sections = [
    [examPlayerStrings.codingInput, coding.inputDescription],
    [examPlayerStrings.codingOutput, coding.outputDescription],
    [examPlayerStrings.codingConstraints, coding.constraints],
  ].filter(([, text]) => text.trim());
  return [
    content,
    ...sections.map(([label, text]) => `**${label}**\n\n${text}`),
    examPlayerStrings.codingLimits(coding.cpuSeconds, coding.memoryKb),
  ].join("\n\n");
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
