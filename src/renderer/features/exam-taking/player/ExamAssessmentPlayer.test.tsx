import { describe, expect, it, vi } from "vitest";
import { act, render, renderHook, screen } from "@testing-library/react";
import { startReadAloud, useA11ySettings } from "@/features/a11y-profile";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import type { ExamQuestion } from "@shared/domain/exam";
import { ExamAssessmentPlayer } from "./ExamAssessmentPlayer";

const question: ExamQuestion = {
  id: "real-q17", stem: "Actual exam stem", stemLang: "vi",
  options: [{ id: "server-option-1", letter: "A", text: "Same label" }, { id: "server-option-2", letter: "B", text: "Same label" }],
};

function renderPlayer(questions = [question], answers: Record<string, string> = {}) {
  const onAnswerChange = vi.fn();
  render(<ExamAssessmentPlayer title="Actual exam" candidate={{ id: "candidate-17", name: "Actual student" }} questions={questions} answers={answers} flagged={[]} onAnswerChange={onAnswerChange} onToggleFlag={vi.fn()} />);
  return { user: userEvent.setup(), onAnswerChange };
}

describe("ExamAssessmentPlayer", () => {
  it.each([" ", "click"])("speaks a focused option's changed selection once for %s and once after arrow navigation", async (action) => {
    function Attempt() {
      const [answers, setAnswers] = useState<Record<string, string>>({});
      return <ExamAssessmentPlayer title="Exam" candidate={{ id: "1", name: "Student" }} questions={[question]} answers={answers} flagged={[]}
        onAnswerChange={(id, value) => setAnswers(current => ({ ...current, [id]: value }))} onToggleFlag={() => {}} />;
    }
    const speak = vi.fn();
    vi.stubGlobal("speechSynthesis", { speak, cancel: vi.fn() });
    vi.stubGlobal("SpeechSynthesisUtterance", class { lang = ""; constructor(public text: string) {} });
    const { result: settings } = renderHook(() => useA11ySettings(s => s));
    act(() => settings.current.set({ readAloud: true }));
    const stop = startReadAloud();
    try {
      render(<Attempt />);
      const user = userEvent.setup();
      await user.click(screen.getByRole("button", { name: "Next" }));
      const options = screen.getAllByRole("radio", { name: "Same label" });
      act(() => options[0].focus());
      speak.mockClear();
      if (action === "click") await user.click(options[0]);
      else await user.keyboard(action);
      await new Promise(resolve => setTimeout(resolve, 20));
      expect(options[0]).toBeChecked();
      expect(speak).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ text: "Same label. Selected" }));
      speak.mockClear();
      await user.keyboard("{ArrowDown}");
      await new Promise(resolve => setTimeout(resolve, 20));
      expect(options[1]).toHaveFocus();
      expect(options[1]).toBeChecked();
      expect(speak).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ text: "Same label. Selected" }));
    } finally {
      stop();
      act(() => settings.current.set({ readAloud: false }));
      vi.unstubAllGlobals();
    }
  });

  it("reads the actual labeled Radix option only after Read aloud opt-in", async () => {
    const speak = vi.fn();
    vi.stubGlobal("speechSynthesis", { speak, cancel: vi.fn() });
    vi.stubGlobal("SpeechSynthesisUtterance", class { lang = ""; constructor(public text: string) {} });
    const { result: settings } = renderHook(() => useA11ySettings(s => s));
    const stop = startReadAloud();
    try {
      const { user } = renderPlayer();
      await user.click(screen.getByRole("button", { name: "Next" }));
      const options = screen.getAllByRole("radio", { name: "Same label" });
      act(() => options[0].focus());
      expect(speak).not.toHaveBeenCalled();
      act(() => settings.current.set({ readAloud: true }));
      act(() => options[1].focus());
      expect(speak).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ text: "Choose one option. Same label. Not selected", lang: "vi" }));
    } finally {
      stop();
      act(() => settings.current.set({ readAloud: false }));
      vi.unstubAllGlobals();
    }
  });

  it("restores by server ID and returns the other ID when duplicate labels are selected", async () => {
    const { user, onAnswerChange } = renderPlayer([question], { [question.id]: "server-option-1" });
    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(screen.getByRole("heading", { name: `Question 1 of 1. ${question.stem}` })).toHaveAttribute("lang", "vi");
    const options = screen.getAllByRole("radio", { name: "Same label" });
    expect(options[0]).toBeChecked();
    await user.click(options[1]);
    expect(onAnswerChange).toHaveBeenCalledWith("real-q17", "server-option-2");
    expect(screen.getByRole("button", { name: "Reset answer" })).toBeDisabled();
  });

  it("shows invalid saved answers instead of silently resetting them", () => {
    const answers = { [question.id]: "Same label" };
    const { onAnswerChange } = renderPlayer([question], answers);
    expect(screen.getByRole("alert")).toHaveTextContent("A saved answer does not match");
    expect(screen.queryByRole("radio")).not.toBeInTheDocument();
    expect(answers).toEqual({ [question.id]: "Same label" });
    expect(onAnswerChange).not.toHaveBeenCalled();
  });

  it("shows unsupported questions as an error rather than rendering the wrong interaction", () => {
    renderPlayer([{ ...question, kind: "essay" } as unknown as ExamQuestion]);
    expect(screen.getByRole("alert")).toHaveTextContent("invalid or unsupported questions");
  });

  it("excludes orphan answers from review and never exposes restart", async () => {
    const { user } = renderPlayer([question], { oldQuestion: "server-option-1" });
    await user.click(screen.getByRole("button", { name: "Review and submit" }));
    expect(screen.getByText("You have answered 0 of 1 questions.")).toBeInTheDocument();
    expect(screen.getByText("Not attempted: question 1.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Start over/ })).not.toBeInTheDocument();
  });
});
