/* SYNCED FROM learnable-web — do not edit in this repo.
   Edit src/shared/... in learnable-web and run pnpm sync:ui. */
import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";

// jsdom has no layout; CodeMirror measures text ranges after updates.
Range.prototype.getClientRects ??= () => [] as unknown as DOMRectList;
Range.prototype.getBoundingClientRect ??= () => new DOMRect();
import userEvent from "@testing-library/user-event";
import { AssessmentPlayer, type AssessmentPlayerProps } from "../AssessmentPlayer";
import type { PlayerQuestion } from "../assessment-player-types";

const questions: PlayerQuestion[] = [
  { id: "one", kind: "single", title: "Multiple choice", prompt: "First stem", options: ["A", "B"] },
  { id: "two", kind: "essay", title: "Essay", prompt: "Second stem" },
];

function renderPlayer(props: Partial<AssessmentPlayerProps> = {}) {
  const handlers = {
    onAnswerChange: vi.fn(),
    onToggleFlag: vi.fn(),
    onStartOver: vi.fn(),
    onGoToSubmission: vi.fn(),
  };
  render(
    <AssessmentPlayer
      title="Demo assessment"
      candidate={{ id: "C1", name: "Candidate" }}
      questions={questions}
      answers={{}}
      flagged={[]}
      {...handlers}
      {...props}
    />,
  );
  return { ...handlers, user: userEvent.setup() };
}

describe("AssessmentPlayer", () => {
  it("opens on the contents table with the candidate and title", () => {
    renderPlayer();
    expect(screen.getByText("C1 - Candidate")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "Demo assessment" })).toHaveClass("sr-only");
    expect(screen.getByRole("heading", { level: 2, name: "Demo assessment" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "1 Unattempted Multiple choice" })).toBeInTheDocument();
  });

  it("reports answers and flags for the current question", async () => {
    const { onAnswerChange, onToggleFlag, user } = renderPlayer();
    await user.click(screen.getByRole("button", { name: "Next" }));
    await user.click(screen.getByRole("radio", { name: "A" }));
    expect(onAnswerChange).toHaveBeenCalledWith("one", "A");
    await user.click(screen.getByRole("button", { name: "Flag" }));
    expect(onToggleFlag).toHaveBeenCalledWith("one");
  });

  it("filters the contents to unanswered questions", async () => {
    const { user } = renderPlayer({ answers: { one: "A" } });
    await user.click(screen.getByRole("tab", { name: /Not attempted \(1\)/ }));
    expect(screen.queryByRole("button", { name: /^1 Answered/ })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "2 Unattempted Essay" })).toBeInTheDocument();
  });

  it("submits from review and shows answered, flagged, and unattempted status badges", async () => {
    const { onGoToSubmission, user } = renderPlayer({
      answers: { one: "A" },
      flagged: ["two"],
    });
    await user.click(screen.getByRole("button", { name: "Review and submit" }));
    expect(
      screen.getByRole("heading", { name: "Review your answers" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("1 answered · 1 flagged · 1 unattempted out of 2 questions"),
    ).toBeInTheDocument();
    expect(within(screen.getByRole("main")).getByText("Answered")).toBeInTheDocument();
    expect(screen.getByText("Flagged ⚑")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Finish & submit" }));
    expect(onGoToSubmission).toHaveBeenCalled();
  });

  it("forwards the submission action from the options overlay", async () => {
    const { onGoToSubmission, user } = renderPlayer();
    await user.click(screen.getByRole("button", { name: "Open options" }));
    await user.click(screen.getByRole("button", { name: /Go to submission page/ }));
    expect(onGoToSubmission).toHaveBeenCalled();
  });

  it("lets the candidate choose a contrast option from the options overlay", async () => {
    const onContrastChange = vi.fn();
    const { user } = renderPlayer({ contrast: "default", onContrastChange });

    await user.click(screen.getByRole("button", { name: "Open options" }));
    await user.click(screen.getByRole("button", { name: "Contrast" }));

    expect(screen.getByRole("radio", { name: "Light" })).toBeChecked();
    await user.click(screen.getByRole("radio", { name: "Dark" }));
    expect(onContrastChange).toHaveBeenCalledWith("dark");

    await user.click(screen.getByRole("radio", { name: "Yellow on black" }));
    expect(onContrastChange).toHaveBeenCalledWith("yellow");

    await user.click(screen.getByRole("radio", { name: "Black on white" }));
    expect(onContrastChange).toHaveBeenCalledWith("white");
  });

  it("supports controlled navigation, interactionLocked, and disabled clear when canClearAnswer is false", async () => {
    const onAnswerChange = vi.fn();
    const onNavigationChange = vi.fn();
    const { rerender } = render(
      <AssessmentPlayer
        title="Live exam"
        candidate={{ id: "C1", name: "Candidate" }}
        questions={[{ id: "one", kind: "single", title: "Multiple choice", prompt: "First stem", options: [{ id: "opt-1", text: "A" }, { id: "opt-2", text: "B" }] }]}
        answers={{ one: "opt-1" }}
        flagged={[]}
        navigation={{ questionId: "one", view: "question", filter: "all" }}
        onNavigationChange={onNavigationChange}
        canClearAnswer={false}
        onAnswerChange={onAnswerChange}
        onToggleFlag={vi.fn()}
      />,
    );

    const user = userEvent.setup();
    expect(screen.getByRole("radio", { name: "A" })).toBeChecked();
    expect(screen.getByRole("button", { name: "Reset answer" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Previous" }));
    expect(onNavigationChange).toHaveBeenCalledWith({ questionId: "one", view: "contents", filter: "all" });

    rerender(
      <AssessmentPlayer
        title="Live exam"
        candidate={{ id: "C1", name: "Candidate" }}
        questions={[{ id: "one", kind: "single", title: "Multiple choice", prompt: "First stem", options: [{ id: "opt-1", text: "A" }, { id: "opt-2", text: "B" }] }]}
        answers={{ one: "opt-1" }}
        flagged={[]}
        navigation={{ questionId: "one", view: "question", filter: "all" }}
        interactionLocked
        onAnswerChange={onAnswerChange}
        onToggleFlag={vi.fn()}
      />,
    );
    expect(screen.getByRole("radio", { name: "B" })).toBeDisabled();
  });

  it("gives a PlantUML essay the full width and the question strip, like a coding question", () => {
    renderPlayer({
      questions: [
        ...questions,
        { id: "uml", kind: "essay", title: "PlantUML", prompt: "Model it", essay: { format: "PlantUml" } },
      ],
      navigation: { questionId: "uml", view: "question", filter: "all" },
    });
    expect(screen.getByRole("textbox", { name: "PlantUML code editor" })).toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: "Question navigation" })).toBeInTheDocument();
    expect(screen.queryByRole("complementary", { name: "All questions" })).not.toBeInTheDocument();
  });
});
