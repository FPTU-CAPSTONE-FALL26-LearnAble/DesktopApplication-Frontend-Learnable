import { z } from "zod";
import { questionsResponseSchema } from "@shared/contracts/exam";
import type { ExamQuestion } from "@shared/domain/exam";
import type {
  Answer,
  Answers,
  PlayerQuestion,
} from "@/shared/ui/patterns/exam/assessment-player-types";
import { examPlayerStrings } from "../strings";

export class ExamPlayerDataError extends Error {
  constructor(public readonly code: "questions" | "answer" | "clear") {
    super(code === "questions" ? examPlayerStrings.invalidQuestions
      : code === "clear" ? examPlayerStrings.cannotClear : examPlayerStrings.invalidAnswer);
    this.name = "ExamPlayerDataError";
  }
}

/** Validate before mapping so unsupported discriminators cannot become single choice. */
export function adaptExamQuestions(input: unknown): PlayerQuestion[] {
  const parsed = questionsResponseSchema.shape.questions.safeParse(input);
  if (!parsed.success) throw new ExamPlayerDataError("questions");
  return parsed.data.map((question) => ({
    id: question.id,
    kind: "single",
    title: examPlayerStrings.singleChoice,
    prompt: question.stem,
    stemLang: question.stemLang,
    options: question.options.map((option) => ({ id: option.id, text: option.text })),
  }));
}

/** Ignore answers from other question sets; never silently discard an invalid current answer. */
export function adaptExamAnswers(questions: readonly ExamQuestion[], input: unknown): Answers {
  const parsed = z.record(z.unknown()).safeParse(input);
  if (!parsed.success) throw new ExamPlayerDataError("answer");
  return Object.fromEntries(questions.flatMap((question) => {
    if (!Object.hasOwn(parsed.data, question.id)) return [];
    const value = parsed.data[question.id];
    if (typeof value !== "string" || !question.options.some((option) => option.id === value)) {
      throw new ExamPlayerDataError("answer");
    }
    return [[question.id, value]];
  }));
}

/** Current saveAnswer accepts only a server option ID; no implicit clear or label conversion. */
export function toExamAnswer(questions: readonly ExamQuestion[], questionId: string, value: Answer) {
  const question = questions.find((item) => item.id === questionId);
  if (!question) throw new ExamPlayerDataError("answer");
  if (value === undefined) throw new ExamPlayerDataError("clear");
  if (typeof value !== "string" || !question.options.some((option) => option.id === value)) {
    throw new ExamPlayerDataError("answer");
  }
  return { questionId, optionId: value };
}

/** Live capabilities intentionally remain conservative until the clear-answer contract exists. */
export const examPlayerCapabilities = { canClearAnswer: false } as const;
