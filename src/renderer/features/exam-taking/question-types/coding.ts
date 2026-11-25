import type { AttemptQuestion } from "@shared/domain/attempt";
import { examPlayerStrings } from "../strings";
import type { QuestionTypeRules } from "./rules";
import { isCode, isSelection } from "./value";

type CodingSpec = NonNullable<AttemptQuestion["coding"]>;

/** The problem text, then its Input, Output and Constraints, and the run limits, as limited Markdown. */
function codingStatement(content: string, coding: CodingSpec) {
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

export const codingRules: QuestionTypeRules = {
  // The player edits C only: the runtime the editor opens in must be a C one.
  supported: question => question.coding?.languageCode.startsWith("c-") ?? false,
  toExamQuestion: question => {
    const coding = question.coding!;
    return {
      id: question.attemptQuestionId,
      kind: "coding",
      stem: codingStatement(question.content, coding),
      options: [],
      coding: {
        samples: coding.examples.map(e => ({ input: e.input, output: e.expectedOutput })),
        starterCode: coding.starterCode,
      },
    };
  },
  // A program in a runtime the question allows, or nothing yet.
  acceptable: (question, value) =>
    isCode(value) ? Object.hasOwn(question.coding?.starterCodes ?? {}, value.languageCode) : isSelection(value) && !value.length,
  savedFields: answer => answer.kind === "Coding" && answer.sourceCode !== undefined && answer.languageCode !== undefined
    ? { code: { sourceCode: answer.sourceCode, languageCode: answer.languageCode } } : {},
  // A side with no program yet sends as an empty selection, as it always has.
  toPayload: side => side.code ? { kind: "Coding", ...side.code } : { kind: "Single", selectedOptionIds: side.selectedOptionIds },
  toPlayerAnswer: value => isCode(value) ? value.sourceCode : (value as readonly string[])[0]!,
  // An emptied program, in the runtime it last used, else the question's own.
  cleared: (question, newest) => ({ sourceCode: "", languageCode: isCode(newest) ? newest.languageCode : question.coding?.languageCode ?? "" }),
  takesCode: true,
  takesText: false,
  payloadFits: (question, answer) =>
    answer.kind === "Coding" && question.coding !== undefined && Object.hasOwn(question.coding.starterCodes, answer.languageCode),
};
