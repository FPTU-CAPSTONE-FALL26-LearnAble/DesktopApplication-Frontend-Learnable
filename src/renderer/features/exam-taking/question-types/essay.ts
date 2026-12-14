import { ESSAY_TEXT_MAX } from "@shared/contracts/attempt";
import type { QuestionTypeRules } from "./rules";
import { isSelection, isText } from "./value";

/** An Essay question, written as plain text or as PlantUML source (`answerFormat`); both save as text. */
export const essayRules: QuestionTypeRules = {
  supported: () => true,
  toExamQuestion: question => ({
    id: question.attemptQuestionId,
    kind: "essay",
    stem: question.content,
    options: [],
    essay: { format: question.answerFormat ?? "Text", maxWords: question.maxWords },
  }),
  // A text within the exam service's limit, or nothing yet.
  acceptable: (_question, value) => isText(value) ? value.text.length <= ESSAY_TEXT_MAX : isSelection(value) && !value.length,
  savedFields: answer => answer.kind === "Essay" && answer.text !== null ? { text: answer.text } : {},
  toPayload: side => ({ kind: "Essay", text: side.text ?? "" }),
  toPlayerAnswer: value => isText(value) ? value.text : (value as readonly string[])[0]!,
  // A cleared essay is saved as an empty text, like an emptied program.
  cleared: () => ({ text: "" }),
  takesCode: false,
  choosesOptions: false,
  takesText: true,
  payloadFits: (_question, answer) => answer.kind === "Essay",
};
