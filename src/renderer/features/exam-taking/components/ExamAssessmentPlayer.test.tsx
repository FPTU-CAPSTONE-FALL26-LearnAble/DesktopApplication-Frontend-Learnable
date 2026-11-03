import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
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
    await user.click(screen.getByRole("button", { name: "Review" }));
    expect(screen.getByText("You have 1 unattempted questions.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Start over/ })).not.toBeInTheDocument();
  });
});
