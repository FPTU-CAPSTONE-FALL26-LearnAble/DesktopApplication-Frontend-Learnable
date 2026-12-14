/* SYNCED FROM learnable-web — do not edit in this repo.
   Edit src/shared/... in learnable-web and run pnpm sync:ui. */
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

// jsdom has no layout; CodeMirror measures text ranges after updates.
Range.prototype.getClientRects ??= () => [] as unknown as DOMRectList;
Range.prototype.getBoundingClientRect ??= () => new DOMRect();
import userEvent from "@testing-library/user-event";
import { PlayerQuestion } from "../PlayerQuestion";
import type {
  Answer,
  PlayerQuestion as PlayerQuestionData,
} from "../assessment-player-types";

function renderQuestion(question: PlayerQuestionData, answer?: Answer) {
  const onAnswerChange = vi.fn();
  render(
    <PlayerQuestion
      question={question}
      questionNumber={1}
      questionCount={1}
      answer={answer}
      flagged={false}
      onAnswerChange={onAnswerChange}
      onReset={vi.fn()}
      onToggleFlag={vi.fn()}
    />,
  );
  return { onAnswerChange, user: userEvent.setup() };
}

const base = { id: "q", title: "Type", prompt: "Stem text" };

describe("PlayerQuestion", () => {
  it("restores and selects stable IDs even when two choices have the same label", async () => {
    const { user, onAnswerChange } = renderQuestion({
      ...base, kind: "single", options: [{ id: "srv-a", text: "Same label" }, { id: "srv-b", text: "Same label" }],
    }, "srv-a");
    const radios = screen.getAllByRole("radio", { name: "Same label" });
    expect(radios[0]).toBeChecked();
    expect(radios[1]).not.toBeChecked();
    await user.click(radios[1]);
    expect(onAnswerChange).toHaveBeenCalledWith("srv-b");
  });

  it("uses stable IDs for multiple response without changing string demos", async () => {
    const { user, onAnswerChange } = renderQuestion({
      ...base, kind: "multi", options: [{ id: "srv-a", text: "Alpha" }, { id: "srv-b", text: "Beta" }],
    }, ["srv-a"]);
    expect(screen.getByRole("checkbox", { name: "Alpha" })).toBeChecked();
    await user.click(screen.getByRole("checkbox", { name: "Beta" }));
    expect(onAnswerChange).toHaveBeenCalledWith(["srv-a", "srv-b"]);
  });

  it.each<[PlayerQuestionData, () => HTMLElement]>([
    [{ ...base, kind: "single", options: ["A", "B"] }, () => screen.getByRole("radio", { name: "A" })],
    [{ ...base, kind: "multi", options: ["A", "B"] }, () => screen.getByRole("checkbox", { name: "A" })],
    [{ ...base, kind: "essay" }, () => screen.getByLabelText("Write your essay")],
    [{ ...base, kind: "textarea" }, () => screen.getByLabelText("Write your response")],
  ])("renders the %#th kind with its response control", (question, control) => {
    renderQuestion(question);
    expect(screen.getByText("Stem text")).toBeInTheDocument();
    expect(control()).toBeInTheDocument();
  });

  // Flag and Reset must meet the 44px target and grow with --text-scale, which
  // the exam sizes guarantee; jsdom has no layout, so check the size contract.
  it.each<[string, PlayerQuestionData]>([
    ["single", { ...base, kind: "single", options: ["A"] }],
    ["multi", { ...base, kind: "multi", options: ["A"] }],
    ["essay", { ...base, kind: "essay" }],
    ["textarea", { ...base, kind: "textarea" }],
  ])("sizes the %s question's Flag and Reset buttons for exams", (_kind, question) => {
    renderQuestion(question);
    expect(screen.getByRole("button", { name: "Flag" })).toHaveAttribute("data-size", "exam");
    expect(screen.getByRole("button", { name: "Reset answer" })).toHaveAttribute("data-size", "exam");
  });

  it("puts an essay's position on its own line above the stem, like multiple choice", () => {
    renderQuestion({ ...base, kind: "essay" });
    const position = screen.getByText("Question 1 of 1.");
    const stem = screen.getByRole("heading", { name: /Stem text/ });
    // Siblings in a vertical stack, not columns of a grid that can squeeze each other.
    expect(position.parentElement).toHaveClass("flex-col");
    expect(stem.closest("section")).toBe(position.parentElement);
  });

  it("adds a multiple-response option to the existing selection", async () => {
    const { onAnswerChange, user } = renderQuestion(
      { ...base, kind: "multi", options: ["A", "B"] },
      ["A"],
    );
    await user.click(screen.getByRole("checkbox", { name: "B" }));
    expect(onAnswerChange).toHaveBeenCalledWith(["A", "B"]);
  });

  it("opens a PlantUML essay in the PlantUML workspace and keeps a Text essay as a plain box", () => {
    const { unmount } = render(
      <PlayerQuestion
        question={{ ...base, kind: "essay", essay: { format: "PlantUml" } }}
        questionNumber={1}
        questionCount={1}
        answer={undefined}
        flagged={false}
        onAnswerChange={vi.fn()}
        onToggleFlag={vi.fn()}
      />,
    );
    expect(screen.getByRole("textbox", { name: "PlantUML code editor" })).toBeInTheDocument();
    unmount();
    renderQuestion({ ...base, kind: "essay", essay: { format: "Text" } });
    expect(screen.queryByRole("textbox", { name: "PlantUML code editor" })).not.toBeInTheDocument();
    expect(screen.getByRole("textbox")).toBeInTheDocument();
  });

  it.each<[string, PlayerQuestionData]>([
    ["coding", { ...base, kind: "coding", coding: { language: "c", samples: [] } }],
    ["PlantUML essay", { ...base, kind: "essay", essay: { format: "PlantUml" } }],
  ])("forwards flagging to the %s workspace", async (_kind, question) => {
    const user = userEvent.setup();
    const onToggleFlag = vi.fn();
    render(
      <PlayerQuestion
        question={question}
        questionNumber={1}
        questionCount={1}
        answer={undefined}
        flagged
        onAnswerChange={vi.fn()}
        onToggleFlag={onToggleFlag}
      />,
    );
    const button = screen.getByRole("button", { name: "Flag" });
    expect(button).toHaveAttribute("aria-pressed", "true");
    await user.click(button);
    expect(onToggleFlag).toHaveBeenCalledTimes(1);
  });
});
