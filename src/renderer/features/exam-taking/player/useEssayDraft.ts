import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ESSAY_TEXT_MAX } from "@shared/contracts/attempt";
import type { ExamQuestion } from "@shared/domain/exam";
import { announce } from "@/shared/a11y/announcer";
import { examPlayerStrings } from "../strings";
import { playerRulesFor } from "../question-types/player";

/** The same wait as the Coding editor's save: long enough not to journal every keystroke. */
export const ESSAY_SAVE_DELAY_MS = 1000;
/** The shared essay field's id prefix (`TextAreaQuestion`). */
const FIELD_ID = "textarea-answer-";

/** Whitespace-separated words, the rule the shared field's own count uses. */
export const countWords = (text: string) => { const trimmed = text.trim(); return trimmed ? trimmed.split(/\s+/).length : 0; };
export const countLines = (text: string) => text === "" ? 0 : text.split("\n").length;

/** Text cut to the exam service's limit, never splitting a surrogate pair. */
function capped(text: string) {
  if (text.length <= ESSAY_TEXT_MAX) return text;
  const end = /[\uD800-\uDBFF]/.test(text[ESSAY_TEXT_MAX - 1]) ? ESSAY_TEXT_MAX - 1 : ESSAY_TEXT_MAX;
  return text.slice(0, end);
}

const isEssayField = (target: EventTarget | null): target is HTMLTextAreaElement =>
  target instanceof HTMLTextAreaElement && target.id.startsWith(FIELD_ID);

interface Options {
  questions: readonly ExamQuestion[];
  /** The answers the journal holds. */
  answers: Record<string, string | string[]>;
  /** Hands one essay's text to the journal. */
  save: (questionId: string, text: string) => void;
  /** The question on screen, or null on Contents and Review. Leaving it saves at once. */
  currentQuestionId: string | null;
  delayMs?: number;
}

/**
 * Each essay's live text while the student types, saved to the journal 1 s after the last keystroke, and at once when
 * the field loses focus, the question changes, Review or Submit opens, the page hides or the player closes (E6). The
 * field is fed from here, so typing never waits on the journal.
 */
export function useEssayDraft({ questions, answers, save, currentQuestionId, delayMs = ESSAY_SAVE_DELAY_MS }: Options) {
  const [live, setLive] = useState<Record<string, string>>({});
  const liveRef = useRef(live);
  liveRef.current = live;
  const unsaved = useRef(new Map<string, string>());
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const saveRef = useRef(save);
  saveRef.current = save;
  const answersRef = useRef(answers);
  answersRef.current = answers;

  const essay = (questionId: string | null) => questions.find(q => q.id === questionId && playerRulesFor(q).typed === "text");
  const textOf = (questionId: string) => {
    const value = liveRef.current[questionId] ?? answersRef.current[questionId];
    return typeof value === "string" ? value : "";
  };

  /** Sends every unsaved essay now. What the journal refuses shows as it was saved. */
  const flush = useCallback(() => {
    if (timer.current) { clearTimeout(timer.current); timer.current = undefined; }
    if (!unsaved.current.size) return;
    const sent = [...unsaved.current];
    unsaved.current.clear();
    for (const [questionId, text] of sent) saveRef.current(questionId, text);
    setLive(current => {
      const next = { ...current };
      for (const [questionId, text] of sent) if (next[questionId] === text) delete next[questionId];
      return next;
    });
  }, []);

  const change = (questionId: string, typed: string) => {
    const question = essay(questionId);
    if (!question) return;
    const text = capped(typed);
    if (text !== typed) announce(examPlayerStrings.essayTooLong(ESSAY_TEXT_MAX), { assertive: true });
    const maxWords = question.essay?.maxWords ?? null;
    if (maxWords !== null) {
      const wasOver = countWords(textOf(questionId)) > maxWords;
      const isOver = countWords(text) > maxWords;
      if (isOver !== wasOver) announce(isOver ? examPlayerStrings.essayOverLimit(maxWords) : examPlayerStrings.essayWithinLimit(maxWords));
    }
    liveRef.current = { ...liveRef.current, [questionId]: text };
    setLive(liveRef.current);
    unsaved.current.set(questionId, text);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(flush, delayMs);
  };

  // Leaving the question (or the player) saves first; a layout cleanup runs before the journal closes on unmount.
  useLayoutEffect(() => flush, [currentQuestionId, flush]);

  useEffect(() => {
    const onFocusOut = (event: FocusEvent) => { if (isEssayField(event.target)) flush(); };
    // The counts on demand, as the code editor's status line (Ctrl+Shift+L); nothing is spoken per keystroke.
    const onKeyDown = (event: KeyboardEvent) => {
      if (!event.ctrlKey || !event.shiftKey || event.altKey || event.key.toLowerCase() !== "l" || !isEssayField(event.target)) return;
      const question = essay(currentQuestionId);
      if (!question) return;
      event.preventDefault();
      const text = textOf(question.id);
      announce(`${examPlayerStrings.essayWords(countWords(text), question.essay?.maxWords ?? null)}, ${examPlayerStrings.essayLines(countLines(text))}`);
    };
    document.addEventListener("focusout", onFocusOut, true);
    document.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("pagehide", flush);
    return () => {
      document.removeEventListener("focusout", onFocusOut, true);
      document.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("pagehide", flush);
    };
  });

  const merged: Record<string, string | string[]> = { ...answers };
  for (const [questionId, text] of Object.entries(live)) {
    if (text === "") delete merged[questionId];
    else merged[questionId] = text;
  }
  const current = essay(currentQuestionId);
  const currentText = current ? textOf(current.id) : "";
  /** The count line for the question on screen: the word limit, or a PlantUML answer's lines. */
  const countLine = !current ? null
    : current.essay?.format === "PlantUml" ? examPlayerStrings.essayLines(countLines(currentText))
    : current.essay?.maxWords != null ? examPlayerStrings.essayWords(countWords(currentText), current.essay.maxWords) : null;

  return { answers: merged, change, flush, countLine };
}
