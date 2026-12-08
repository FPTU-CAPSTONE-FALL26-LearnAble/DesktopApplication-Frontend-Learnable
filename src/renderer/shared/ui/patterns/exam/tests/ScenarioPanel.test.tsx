/* SYNCED FROM learnable-web — do not edit in this repo.
   Edit src/shared/... in learnable-web and run pnpm sync:ui. */
import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expectNoAxeViolations } from "@/shared/ui/testing/expectNoAxeViolations";
import { AssessmentPlayer, type AssessmentPlayerProps } from "../AssessmentPlayer";
import type { PlayerQuestion } from "../assessment-player-types";

const questions: PlayerQuestion[] = [
  { id: "q1", kind: "essay", title: "Essay", prompt: "List the main functional requirements." },
  { id: "q2", kind: "essay", title: "Essay", prompt: "List the non-functional requirements." },
];

const scenario = {
  content: "A university library wants to modernize book borrowing and reservations.",
  instructions: "Answer all questions based on the scenario above in order.",
};

function renderPlayer(props: Partial<AssessmentPlayerProps> = {}) {
  const result = render(
    <AssessmentPlayer
      title="SWR302 Practical Exam"
      candidate={{ id: "SE1234", name: "Student" }}
      questions={questions}
      answers={{}}
      flagged={[]}
      onAnswerChange={vi.fn()}
      onToggleFlag={vi.fn()}
      onGoToSubmission={vi.fn()}
      {...props}
    />,
  );
  return { ...result, user: userEvent.setup() };
}

describe("AssessmentPlayer shared scenario", () => {
  it("renders no scenario UI when the exam has no scenario", async () => {
    const { user } = renderPlayer();
    expect(screen.queryByRole("heading", { name: "Shared scenario" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Start question 1" }));
    expect(screen.queryByRole("button", { name: /shared scenario/i })).not.toBeInTheDocument();
  });

  it("shows the shared scenario inline on the contents screen and passes axe", async () => {
    const { container } = renderPlayer({
      scenario: { ...scenario, audio: <button type="button">Play scenario audio</button> },
    });
    const region = screen.getByRole("region", { name: "Shared scenario" });
    expect(within(region).getByText(scenario.content)).toBeInTheDocument();
    expect(within(region).getByText(scenario.instructions)).toBeInTheDocument();
    expect(within(region).getByRole("button", { name: "Play scenario audio" })).toBeInTheDocument();
    await expectNoAxeViolations(container);
  });

  it("toggles the docked scenario sidebar during questions, keeps it open across questions, and closes on Escape", async () => {
    const { container, user } = renderPlayer({ scenario });

    await user.click(screen.getByRole("button", { name: "Start question 1" }));
    const toggle = screen.getByRole("button", { name: "Show shared scenario" });
    expect(toggle).toHaveAttribute("aria-expanded", "false");

    await user.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    const aside = screen.getByRole("complementary", { name: "Shared scenario" });
    expect(within(aside).getByText(scenario.content)).toBeInTheDocument();
    expect(within(aside).getByText(scenario.instructions)).toBeInTheDocument();
    expect(within(aside).getByRole("heading", { name: "Shared scenario" })).toHaveFocus();
    await expectNoAxeViolations(container);

    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(screen.getByText("List the non-functional requirements.")).toBeInTheDocument();
    expect(screen.getByRole("complementary", { name: "Shared scenario" })).toBeInTheDocument();

    const heading = within(screen.getByRole("complementary", { name: "Shared scenario" })).getByRole("heading", {
      name: "Shared scenario",
    });
    heading.focus();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("complementary", { name: "Shared scenario" })).not.toBeInTheDocument();
    expect(toggle).toHaveFocus();
  });
});
