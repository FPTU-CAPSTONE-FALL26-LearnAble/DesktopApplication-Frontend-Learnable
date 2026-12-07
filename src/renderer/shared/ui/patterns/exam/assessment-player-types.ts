/* SYNCED FROM learnable-web — do not edit in this repo.
   Edit src/shared/... in learnable-web and run pnpm sync:ui. */
import type { ReactNode } from "react";

/**
 * The kinds the Backend can send: Single, Multiple, Essay and Coding.
 * "textarea" is the plain answer box hosts use for a coding question in a
 * language the player cannot run.
 */
export type QuestionKind = "single" | "multi" | "essay" | "textarea" | "coding";

/** Shared exam context (e.g. an SWR case study) that applies across questions. */
export interface PlayerScenario {
  content?: string | null;
  instructions?: string | null;
  /** Optional audio controls supplied by the host for the shared scenario. */
  audio?: ReactNode;
}

/** A C coding question: samples shown in the problem and run by the sandbox. */
export interface CodingConfig {
  language: "c";
  /** Problem name shown above the statement, e.g. "Sum of even numbers". */
  title?: string;
  samples: { input: string; output: string }[];
  /** Pre-filled into the editor while there is no saved answer. */
  starterCode?: string;
}

/** One sample test's outcome from the code sandbox. */
export interface CodeTestResult {
  /** 1-based, matches the sample order. */
  index: number;
  outcome: "passed" | "failed" | "timeLimitExceeded" | "runtimeError";
  input: string;
  expectedOutput: string;
  actualOutput: string;
  message?: string;
}

/**
 * Thrown by a host's `onRunCode` when it knows why the code could not run,
 * for example that the run limit is reached. The player shows and announces
 * `reason` in place of its generic "couldn't run" text, and offers no retry,
 * since running again would not help. Any other error keeps the generic text.
 */
export class CodeRunFailure extends Error {
  constructor(public readonly reason: string) {
    super(reason);
    this.name = "CodeRunFailure";
  }
}

/** What a code run returns; transport failures are thrown instead. */
export type CodeRunResult =
  | { status: "compiled"; tests: CodeTestResult[] }
  | {
      status: "compileError";
      errors: { line: number; column?: number; message: string }[];
    };

export interface PlayerOption {
  id: string;
  text: string;
  disabled?: boolean;
}

export interface PlayerQuestion {
  id: string;
  kind: QuestionKind;
  /** Question type shown in the contents table, e.g. "Multiple choice". */
  title: string;
  prompt: string;
  stemLang?: string;
  /** Strings retain the demo's label-as-ID behavior; live choices use explicit IDs. */
  options?: (string | PlayerOption)[];
  image?: { src: string; alt: string };
  /** Kind "coding" only; its `prompt` is limited Markdown. */
  coding?: CodingConfig;
  /**
   * Kind "essay" only. "PlantUml" answers are PlantUML source, written in the
   * PlantUML workspace (its `prompt` is limited Markdown); default "Text".
   */
  essay?: { format: "Text" | "PlantUml" };
}

/** A question answered in a full-width workspace instead of the reading column. */
export function usesWorkspace(question: PlayerQuestion | undefined) {
  return (
    question?.kind === "coding" ||
    (question?.kind === "essay" && question.essay?.format === "PlantUml")
  );
}

export type Answer = string | string[] | undefined;
export type Answers = Record<string, Answer>;

export type PlayerView = "question" | "contents" | "review";
export type PlayerFilter = "all" | "unanswered" | "flagged";

/** Host-controlled position, stable across question ordering and reloads. */
export interface PlayerNavigation {
  questionId: string | null;
  view: PlayerView;
  filter: PlayerFilter;
}

export function answerState(answer: Answer) {
  return Array.isArray(answer) ? answer.length > 0 : Boolean(answer);
}

