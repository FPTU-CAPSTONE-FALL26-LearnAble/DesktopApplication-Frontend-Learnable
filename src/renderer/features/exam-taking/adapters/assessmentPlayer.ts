import { z } from "zod";
import { examOptionSchema, examQuestionSchema } from "@shared/contracts/exam";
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

/** A C Coding question: its statement, public examples and starter program, and no options. */
const codingQuestionSchema = examQuestionSchema.extend({
  kind: z.literal("coding"),
  options: z.array(examOptionSchema).length(0),
  coding: z.object({ samples: z.array(z.object({ input: z.string(), output: z.string() })), starterCode: z.string().optional() }),
});
/** An Essay question: its text, how the answer is written, and no options. */
const essayQuestionSchema = examQuestionSchema.extend({
  kind: z.literal("essay"),
  options: z.array(examOptionSchema).length(0),
  essay: z.object({ format: z.enum(["Text", "PlantUml"]), maxWords: z.number().int().positive().nullable() }),
});
/** The player's question kinds: single choice, multiple response, C Coding and Essay. The legacy wire stays single choice only. */
const playerQuestionsSchema = z.array(z.union([codingQuestionSchema, essayQuestionSchema,
  examQuestionSchema.extend({ kind: z.enum(["single", "multiple"]).optional() })]))
  .min(1).refine((questions) => new Set(questions.map((question) => question.id)).size === questions.length);

/** Validate before mapping so unsupported discriminators cannot become single choice. */
export function adaptExamQuestions(input: unknown): PlayerQuestion[] {
  const parsed = playerQuestionsSchema.safeParse(input);
  if (!parsed.success) throw new ExamPlayerDataError("questions");
  return parsed.data.map((question): PlayerQuestion => question.kind === "essay" ? {
    id: question.id,
    kind: "essay",
    title: question.essay.format === "PlantUml" ? examPlayerStrings.plantUml : examPlayerStrings.essay,
    // The limit and the PlantUML hint are read with the question, since the shared field takes no description yet.
    prompt: [question.stem,
      ...(question.essay.format === "PlantUml" ? [examPlayerStrings.plantUmlHint] : []),
      ...(question.essay.maxWords !== null ? [examPlayerStrings.essayWordLimit(question.essay.maxWords)] : [])].join(" "),
    stemLang: question.stemLang,
  } : question.kind === "coding" ? {
    id: question.id,
    kind: "coding",
    title: examPlayerStrings.coding,
    prompt: question.stem,
    stemLang: question.stemLang,
    coding: { language: "c", samples: question.coding.samples, starterCode: question.coding.starterCode },
  } : {
    id: question.id,
    kind: question.kind === "multiple" ? "multi" : "single",
    title: question.kind === "multiple" ? examPlayerStrings.multipleResponse : examPlayerStrings.singleChoice,
    prompt: question.stem,
    stemLang: question.stemLang,
    options: question.options.map((option) => ({ id: option.id, text: option.text })),
  });
}

/** Ignore answers from other question sets; never silently discard an invalid current answer. */
export function adaptExamAnswers(questions: readonly ExamQuestion[], input: unknown): Answers {
  const parsed = z.record(z.unknown()).safeParse(input);
  if (!parsed.success) throw new ExamPlayerDataError("answer");
  return Object.fromEntries(questions.flatMap((question) => {
    if (!Object.hasOwn(parsed.data, question.id)) return [];
    const value = parsed.data[question.id];
    if (!validAnswer(question, value)) throw new ExamPlayerDataError("answer");
    return [[question.id, value]];
  }));
}

/** Single choice holds one of its options; multiple response a distinct subset of them; Coding a program; Essay a text. */
function validAnswer(question: ExamQuestion, value: unknown): value is string | string[] {
  const own = (option: unknown) => question.options.some((item) => item.id === option);
  if (question.kind === "coding" || question.kind === "essay") return typeof value === "string";
  return question.kind === "multiple"
    ? Array.isArray(value) && new Set(value).size === value.length && value.every(own)
    : typeof value === "string" && own(value);
}

/**
 * Maps a selection to server option IDs; no label conversion. A clear is never mapped here: only a host that saves it
 * may accept it. A multiple-response question maps its whole selection, which may be empty.
 */
export function toExamAnswer(questions: readonly ExamQuestion[], questionId: string, value: Answer):
  { questionId: string; optionId: string } | { questionId: string; optionIds: string[] } | { questionId: string; code: string }
  | { questionId: string; text: string } {
  const question = questions.find((item) => item.id === questionId);
  if (!question) throw new ExamPlayerDataError("answer");
  if (value === undefined) throw new ExamPlayerDataError("clear");
  if (!validAnswer(question, value)) throw new ExamPlayerDataError("answer");
  if (question.kind === "coding") return { questionId, code: value as string };
  if (question.kind === "essay") return { questionId, text: value as string };
  return Array.isArray(value) ? { questionId, optionIds: value } : { questionId, optionId: value };
}
