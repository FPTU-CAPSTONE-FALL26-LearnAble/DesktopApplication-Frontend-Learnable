import type { ExamQuestion } from "@shared/domain/exam";
import type { PlayerQuestion } from "@/shared/ui/patterns/exam/assessment-player-types";
import { examPlayerStrings } from "../strings";

/** The player's question kinds. A legacy question with no kind is single choice. */
export type PlayerKind = NonNullable<ExamQuestion["kind"]>;
/** An answer the player hands back for the host to apply. */
export type ExamAnswer =
  | { questionId: string; optionId: string } | { questionId: string; optionIds: string[] }
  | { questionId: string; code: string } | { questionId: string; text: string };

/**
 * What differs between question kinds once a question is in the player's model (`ExamQuestion`). The snapshot's own
 * types are handled by `rules.ts`; this is the same table for the player's vocabulary.
 */
export interface PlayerKindRules {
  /** The question as the shared assessment player renders it. Called only on a validated question. */
  toPlayerQuestion(question: ExamQuestion): PlayerQuestion;
  /** An answer this question can hold in the player: one of its options, a distinct subset of them, or a typed text. */
  validAnswer(question: ExamQuestion, value: unknown): value is string | string[];
  /** The edit to apply for a valid answer. */
  toExamAnswer(questionId: string, value: string | string[]): ExamAnswer;
  /** How the answer is typed instead of chosen: a program, a text, or neither. */
  readonly typed: "code" | "text" | null;
  /** How gestures choose options: one at a time, toggling a selection, or not at all (typed answers, BR-19). */
  readonly gestureSelection: "single" | "multiple" | null;
}

const own = (question: ExamQuestion, option: unknown) => question.options.some(item => item.id === option);

function choice(multiple: boolean): PlayerKindRules {
  return {
    toPlayerQuestion: question => ({
      id: question.id,
      kind: multiple ? "multi" : "single",
      title: multiple ? examPlayerStrings.multipleResponse : examPlayerStrings.singleChoice,
      prompt: question.stem,
      stemLang: question.stemLang,
      options: question.options.map(option => ({ id: option.id, text: option.text })),
    }),
    validAnswer: (question, value): value is string | string[] => multiple
      ? Array.isArray(value) && new Set(value).size === value.length && value.every(option => own(question, option))
      : typeof value === "string" && own(question, value),
    toExamAnswer: (questionId, value) => Array.isArray(value) ? { questionId, optionIds: value } : { questionId, optionId: value },
    typed: null,
    gestureSelection: multiple ? "multiple" : "single",
  };
}

const coding: PlayerKindRules = {
  toPlayerQuestion: question => ({
    id: question.id,
    kind: "coding",
    title: examPlayerStrings.coding,
    prompt: question.stem,
    stemLang: question.stemLang,
    coding: { language: "c", samples: question.coding!.samples, starterCode: question.coding!.starterCode },
  }),
  validAnswer: (_question, value): value is string => typeof value === "string",
  toExamAnswer: (questionId, value) => ({ questionId, code: value as string }),
  typed: "code",
  gestureSelection: null,
};

const essay: PlayerKindRules = {
  toPlayerQuestion: question => {
    const { format, maxWords } = question.essay!;
    return {
      id: question.id,
      kind: "essay",
      title: format === "PlantUml" ? examPlayerStrings.plantUml : examPlayerStrings.essay,
      // The limit and the PlantUML hint are read with the question, since the shared field takes no description yet.
      prompt: [question.stem,
        ...(format === "PlantUml" ? [examPlayerStrings.plantUmlHint] : []),
        ...(maxWords !== null ? [examPlayerStrings.essayWordLimit(maxWords)] : [])].join(" "),
      stemLang: question.stemLang,
    };
  },
  validAnswer: (_question, value): value is string => typeof value === "string",
  toExamAnswer: (questionId, value) => ({ questionId, text: value as string }),
  typed: "text",
  gestureSelection: null,
};

const PLAYER: Record<PlayerKind, PlayerKindRules> = { single: choice(false), multiple: choice(true), coding, essay };

export const playerRulesFor = (question: Pick<ExamQuestion, "kind">): PlayerKindRules => PLAYER[question.kind ?? "single"];
