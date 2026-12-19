import type { AttemptQuestion, AttemptSnapshot } from "@shared/domain/attempt";
import { examPlayer, strings } from "@/strings";
import { codingStatement } from "../question-types/coding";
import { rulesFor } from "../question-types/rules";

/**
 * One step of reading a question through. `say` is the computer voice; `clip` is the exam service's recording, and its
 * `fallback` is said instead when the recording cannot be played. `key` is what the player marks as playing.
 * `section` is 0 for the lead-in and the question, then 1 for option A, 2 for B…: what skipping moves between.
 */
export type ReadingStep =
  | { kind: "say"; key: string; text: string; section: number }
  | { kind: "clip"; key: string; optionId?: string; fallback: string; section: number };

export interface ReadingPlan {
  steps: ReadingStep[];
  /** The options read, in order: section n is `options[n - 1]`. */
  options: { optionId: string; label: string }[];
  /** Said after the end tone. */
  end: string;
}

/** Key the player shows while a lead-in or "Option A" is being said: no speaker button matches it. */
export const LEAD_IN_KEY = "lead-in";

/** Drops the Markdown marks the screen draws as formatting, which a voice would otherwise read out as symbols. */
export function plainText(markdown: string): string {
  return markdown
    .replace(/```\w*/g, " ")
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/^\s{0,3}#{1,6}\s+/gm, "")
    .replace(/^\s{0,3}[-*+]\s+/gm, "")
    .replace(/\*\*|__|`/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * The question as the computer voice reads it: its text, and for a coding question the whole problem the screen shows
 * (Input, Output, Constraints, limits) and each sample's input and output.
 */
export function questionText(question: AttemptQuestion): string {
  const coding = question.coding;
  if (!coding) return plainText(question.content);
  const labels = strings.exam.coding;
  const samples = coding.examples.map((example, index) =>
    `${labels.sample(index + 1)}. ${labels.input}: ${example.input.trim()}. ${labels.output}: ${example.expectedOutput.trim()}.`);
  return [plainText(codingStatement(question.content, coding)), ...samples].join(" ");
}

/** What the read-through needs to know beyond the paper itself. */
export interface ReadingState {
  /** The question has an answer (a multiple-response question: at least one option chosen). */
  answered?: boolean;
}

/**
 * "Question 3 of 10, answered. Multiple choice, choose one, 4 options.": where the question is, whether it is
 * answered, and what kind it is.
 */
export function questionIntro(snapshot: AttemptSnapshot, question: AttemptQuestion, { answered = false }: ReadingState = {}): string {
  const ordered = [...snapshot.questions].sort((a, b) => a.position - b.position);
  const number = ordered.findIndex(q => q.attemptQuestionId === question.attemptQuestionId) + 1;
  const options = rulesFor(question).choosesOptions ? question.options.length : 0;
  return examPlayer.readingIntro(number, ordered.length, kindOf(question), options, answered);
}

function kindOf(question: AttemptQuestion): string {
  switch (question.questionType) {
    case "Single": return examPlayer.readingKindSingle;
    case "Multiple": return examPlayer.readingKindMultiple;
    case "Coding": return examPlayer.coding;
    case "Essay": return question.answerFormat === "PlantUml" ? examPlayer.plantUml : examPlayer.essay;
  }
}

/**
 * How Ctrl+Shift+5 reads `question`: "Question 3 of 10. Multiple choice, choose one, 4 options.", the question, then
 * "Option A." and its recording for each option, and an end line. Every option is read, recorded or not, so the count
 * in the lead-in always matches what follows.
 */
export function readingPlan(snapshot: AttemptSnapshot, question: AttemptQuestion, state: ReadingState = {}): ReadingPlan {
  const ordered = [...snapshot.questions].sort((a, b) => a.position - b.position);
  const number = ordered.findIndex(q => q.attemptQuestionId === question.attemptQuestionId) + 1;
  const options = rulesFor(question).choosesOptions
    ? [...question.options].sort((a, b) => a.position - b.position)
    : [];
  const text = questionText(question);
  const steps: ReadingStep[] = [
    { kind: "say", key: LEAD_IN_KEY, text: questionIntro(snapshot, question, state), section: 0 },
    question.audio
      ? { kind: "clip", key: "question", fallback: text, section: 0 }
      : { kind: "say", key: "question", text, section: 0 },
  ];
  options.forEach((option, index) => {
    const section = index + 1;
    const lead = examPlayer.readingOption(option.label);
    const text = plainText(option.content);
    if (option.audio) {
      steps.push({ kind: "say", key: LEAD_IN_KEY, text: lead, section });
      steps.push({ kind: "clip", key: option.optionId, optionId: option.optionId, fallback: text, section });
    } else {
      steps.push({ kind: "say", key: option.optionId, text: `${lead} ${text}`, section });
    }
  });
  return {
    steps,
    options: options.map(({ optionId, label }) => ({ optionId, label })),
    end: examPlayer.readingEnd(number),
  };
}
