import type { AnswerPayload } from "@shared/domain/attempt";

/** A Coding question's program and the runtime it is written for. */
export interface CodeValue { sourceCode: string; languageCode: string }
/** An Essay question's text, exactly as typed. */
export interface TextValue { text: string }
/** A question's answer as the journal holds it: a selection, a Coding question's program, or an Essay question's text. */
export type AnswerValue = readonly string[] | CodeValue | TextValue;
export const isSelection = (value: AnswerValue): value is readonly string[] => Array.isArray(value);
export const isCode = (value: AnswerValue): value is CodeValue => !isSelection(value) && "sourceCode" in value;
export const isText = (value: AnswerValue): value is TextValue => !isSelection(value) && "text" in value;
/** How one side of a journal entry (accepted or draft) stores an answer. */
export interface SideFields { selectedOptionIds: string[]; code?: CodeValue; text?: string }
/** The answer one side of a journal entry holds. */
export const sideValue = (side: SideFields): AnswerValue =>
  side.code ?? (side.text !== undefined ? { text: side.text } : side.selectedOptionIds);
export const payloadValue = (answer: AnswerPayload): AnswerValue =>
  answer.kind === "Coding" ? { sourceCode: answer.sourceCode, languageCode: answer.languageCode }
    : answer.kind === "Essay" ? { text: answer.text } : answer.selectedOptionIds;
/** The fields a journal side stores for an answer. */
export const sideFields = (value: AnswerValue): SideFields =>
  isCode(value) ? { selectedOptionIds: [], code: { ...value } }
    : isText(value) ? { selectedOptionIds: [], text: value.text } : { selectedOptionIds: [...(value as readonly string[])] };
/** Nothing saved: an empty selection, program or text. Whitespace-only text counts as saved here. */
export const isUnanswered = (value: AnswerValue) =>
  isCode(value) ? value.sourceCode === "" : isText(value) ? value.text === "" : (value as readonly string[]).length === 0;
export const sameValue = (a: AnswerValue, b: AnswerValue) => {
  if (isCode(a) || isCode(b)) return isCode(a) && isCode(b) && a.sourceCode === b.sourceCode && a.languageCode === b.languageCode;
  if (isText(a) || isText(b)) return isText(a) && isText(b) && a.text === b.text;
  const x = a as readonly string[], y = b as readonly string[];
  return x.length === y.length && x.every((option, index) => option === y[index]);
};
/** The exam service's canonical (ordinal) order, so a selection compares and replays identically. */
export const canonical = (optionIds: readonly string[]) => [...new Set(optionIds)].sort();
