import { announce } from "@/shared/a11y/announcer";
import { strings } from "@/strings";
import { describeElement } from "@/lib/accessibility/describeElement";
import type { PlayerNavigation } from "@/shared/ui/patterns/exam/assessment-player-types";
import type { ExamQuestion } from "@shared/domain/exam";
import type { GestureAction } from "@shared/domain/gestures";
import { examPlayer } from "@/strings";
import { playerRulesFor } from "../question-types/player";

/** Configured "option A–D" gestures, as the displayed position of the option. */
const OPTION_INDEX: Partial<Record<GestureAction, number>> = { optionA: 0, optionB: 1, optionC: 2, optionD: 3 };

/** What a gesture can see and change in an exam screen. */
export interface GestureTarget {
  questions: ExamQuestion[];
  navigation: PlayerNavigation;
  navigate: (next: PlayerNavigation) => void;
  answers: Record<string, string | string[]>;
  /** Single choice: make this option the answer. */
  select: (questionId: string, optionId: string) => void;
  /** Multiple response: replace the selection. Without it, a multiple-response question ignores option gestures. */
  setSelection?: (questionId: string, optionIds: string[]) => void;
}

/**
 * READ_FOCUSED_CONTENT: says what has focus through the live region, so a screen reader or the desktop's own read
 * aloud speaks it, without activating anything. With nothing focused it reads the screen's heading.
 */
export function readFocusedContent(): void {
  const focused = document.activeElement;
  const target = focused instanceof HTMLElement && focused !== document.body ? focused : document.querySelector<HTMLElement>("main h1, h1");
  const text = target ? describeElement(target) : "";
  if (text) announce(text);
}

/**
 * Chooses `option`: selects it in a single-choice question, toggles it in a multiple-response one, and says which
 * option it was in one announcement (a second would replace the first before it is heard).
 */
function choose(target: GestureTarget, question: ExamQuestion, option: ExamQuestion["options"][number], multiple: boolean): void {
  if (!multiple) {
    announce(strings.announce.answerSelected(option.letter));
    target.select(question.id, option.id);
    return;
  }
  if (!target.setSelection) return;
  const current = target.answers[question.id];
  const selected = Array.isArray(current) ? current : typeof current === "string" && current ? [current] : [];
  const next = selected.includes(option.id) ? selected.filter((id) => id !== option.id) : [...selected, option.id];
  // In displayed order, like the player's own checkboxes.
  const ordered = question.options.map((item) => item.id).filter((id) => next.includes(id));
  target.setSelection(question.id, ordered);
  const change = next.includes(option.id) ? strings.announce.answerSelected(option.letter) : strings.announce.answerDeselected(option.letter);
  announce(`${change}, ${examPlayer.selectedCount(ordered.length)}`);
}

/**
 * Chooses an option of the open question by id, as an option gesture would (Ctrl+Enter on the option being read). Does
 * nothing on a question answered by typing, or for an option the question lacks. The caller decides whether editing is
 * allowed.
 */
export function chooseOptionById(target: GestureTarget, optionId: string): void {
  const { questions, navigation } = target;
  const question = navigation.view === "question" ? questions.find((q) => q.id === navigation.questionId) : undefined;
  const selection = question ? playerRulesFor(question).gestureSelection : null;
  const option = question?.options.find((item) => item.id === optionId);
  if (question && selection && option) choose(target, question, option, selection === "multiple");
}

/**
 * Carries out an editing gesture (everything except "read") on an exam screen. The caller decides whether editing is
 * allowed. Next and previous move through Contents, the questions and Review. An option gesture selects that option
 * of a single-choice question and toggles it in a multiple-response one; an option the question lacks does nothing.
 * "confirm" (built-in settings only) moves a single-choice answer to the next option.
 */
export function applyGestureAction(action: GestureAction, target: GestureTarget): void {
  const { questions, navigation, navigate } = target;
  const currentIndex = Math.max(0, questions.findIndex((q) => q.id === navigation.questionId));
  const question = navigation.view === "question" ? questions[currentIndex] : undefined;
  const goTo = (index: number) => {
    if (questions[index]) navigate({ ...navigation, questionId: questions[index].id, view: "question" });
  };
  if (action === "next") {
    if (navigation.view === "contents") goTo(0);
    else if (navigation.view === "question" && currentIndex === questions.length - 1) navigate({ ...navigation, view: "review" });
    else if (navigation.view === "question") goTo(currentIndex + 1);
    return;
  }
  if (action === "prev") {
    if (navigation.view === "review") goTo(questions.length - 1);
    else if (navigation.view === "question" && currentIndex === 0) navigate({ ...navigation, view: "contents" });
    else if (navigation.view === "question") goTo(currentIndex - 1);
    return;
  }
  // Option gestures do nothing on a Coding or Essay question, which is answered by typing (BR-19).
  const selection = question ? playerRulesFor(question).gestureSelection : null;
  if (!question || !selection) return;
  const multiple = selection === "multiple";
  if (action === "confirm") {
    if (multiple) return;
    const ids = question.options.map((option) => option.id);
    const current = target.answers[question.id];
    const nextId = ids[(ids.indexOf(typeof current === "string" ? current : "") + 1) % ids.length];
    const option = question.options.find((item) => item.id === nextId);
    if (option) { announce(strings.announce.answerSelected(option.letter)); target.select(question.id, option.id); }
    return;
  }
  const index = OPTION_INDEX[action];
  const option = index === undefined ? undefined : question.options[index];
  if (option) choose(target, question, option, multiple);
}
