import type { AnswerPayload, AttemptAnswer, AttemptQuestion, AttemptQuestionType } from "@shared/domain/attempt";
import type { ExamQuestion } from "@shared/domain/exam";
import type { AnswerValue, SideFields } from "./value";
import { multipleRules, singleRules } from "./choice";
import { codingRules } from "./coding";
import { essayRules } from "./essay";

/**
 * Everything that differs between question types, in one place per type. Code outside `question-types/` asks a
 * question's rules instead of comparing `questionType` itself, so a new type is added here and nowhere else.
 */
export interface QuestionTypeRules {
  /** Whether the player can answer this question. One it cannot answer blocks the whole paper. */
  supported(question: AttemptQuestion): boolean;
  /** The question as the player shows it. Only called on a supported question. */
  toExamQuestion(question: AttemptQuestion): ExamQuestion;
  /** A value this question can hold: its own options, a program in a runtime it allows, or a text within the limit. */
  acceptable(question: AttemptQuestion, value: AnswerValue): boolean;
  /** The program or text a saved answer holds, as a journal side stores it. The selection is read the same for all. */
  savedFields(answer: AttemptAnswer["answer"]): Pick<SideFields, "code" | "text">;
  /** The request body that sends a journal side's answer. */
  toPayload(side: SideFields): AnswerPayload;
  /** The answer as the player holds it. Never called with an unanswered value. */
  toPlayerAnswer(value: AnswerValue): string | string[];
  /** The value that leaves the question unanswered, given the newest value it holds. */
  cleared(question: AttemptQuestion, newest: AnswerValue): AnswerValue;
  /** A program can be typed into this question (`setCode`). */
  readonly takesCode: boolean;
  /** The answer is chosen from options shown in the question, each with its own row (and its own recording). */
  readonly choosesOptions: boolean;
  /** A text can be typed into this question (`setText`). */
  readonly takesText: boolean;
  /** A submitted answer fits this question: the same type, and its options or runtime belong to it. */
  payloadFits(question: AttemptQuestion, answer: AnswerPayload): boolean;
}

const RULES: Record<AttemptQuestionType, QuestionTypeRules> = {
  Single: singleRules, Multiple: multipleRules, Coding: codingRules, Essay: essayRules,
};

export const rulesFor = (question: Pick<AttemptQuestion, "questionType">): QuestionTypeRules => RULES[question.questionType];
/** A stored operation was made for a question of this type. */
export const isPayloadFor = (question: Pick<AttemptQuestion, "questionType">, answer: AnswerPayload) =>
  answer.kind === question.questionType;
