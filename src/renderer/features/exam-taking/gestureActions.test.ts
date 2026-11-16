import { afterEach, expect, it, vi } from "vitest";
import { announce } from "@/shared/a11y/announcer";
import type { ExamQuestion } from "@shared/domain/exam";
import { applyGestureAction, type GestureTarget } from "./gestureActions";

vi.mock("@/shared/a11y/announcer", () => ({ announce: vi.fn() }));
afterEach(() => { vi.mocked(announce).mockClear(); });

const question: ExamQuestion = { id: "q1", kind: "multiple", stem: "Pick", options: [
  { id: "a", letter: "A", text: "One" }, { id: "b", letter: "B", text: "Two" }, { id: "c", letter: "C", text: "Three" },
] };

it("says which multiple-response option a gesture changed, with the count, in one announcement", () => {
  const answers: Record<string, string | string[]> = {};
  const target: GestureTarget = {
    questions: [question], navigation: { questionId: "q1", view: "question", filter: "all" }, navigate: () => {}, answers,
    select: () => {}, setSelection: (questionId, optionIds) => { answers[questionId] = optionIds; },
  };
  applyGestureAction("optionB", target);
  expect(announce).toHaveBeenCalledExactlyOnceWith("Selected B, 1 option selected");
  applyGestureAction("optionB", target);
  expect(announce).toHaveBeenCalledTimes(2);
  expect(announce).toHaveBeenLastCalledWith("Deselected B, No options selected");
});
