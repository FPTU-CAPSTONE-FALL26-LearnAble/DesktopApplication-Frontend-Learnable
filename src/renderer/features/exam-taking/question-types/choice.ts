import type { AttemptQuestion } from "@shared/domain/attempt";
import type { QuestionTypeRules } from "./rules";
import { isSelection } from "./value";

const ownOptions = (question: AttemptQuestion, optionIds: readonly string[]) =>
  optionIds.every(option => question.options.some(o => o.optionId === option));

/** Single choice holds at most one of its options; multiple response any subset of them. */
function choiceRules(type: "Single" | "Multiple"): QuestionTypeRules {
  const multiple = type === "Multiple";
  return {
    supported: () => true,
    toExamQuestion: question => ({
      id: question.attemptQuestionId,
      kind: multiple ? "multiple" : "single",
      stem: question.content,
      options: [...question.options].sort((a, b) => a.position - b.position)
        .map(o => ({ id: o.optionId, letter: o.label, text: o.content })),
    }),
    acceptable: (question, value) => isSelection(value) && (multiple || value.length <= 1) && ownOptions(question, value),
    savedFields: () => ({}),
    toPayload: side => ({ kind: type, selectedOptionIds: side.selectedOptionIds }),
    toPlayerAnswer: value => multiple ? [...(value as readonly string[])] : (value as readonly string[])[0]!,
    cleared: () => [],
    takesCode: false,
    choosesOptions: true,
    takesText: false,
    payloadFits: (question, answer) => answer.kind === type && ownOptions(question, answer.selectedOptionIds),
  };
}

export const singleRules = choiceRules("Single");
export const multipleRules = choiceRules("Multiple");
