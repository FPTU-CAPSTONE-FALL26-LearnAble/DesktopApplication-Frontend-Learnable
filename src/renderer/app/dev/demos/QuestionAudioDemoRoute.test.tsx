import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QuestionAudioDemoRoute } from "./QuestionAudioDemoRoute";

describe("QuestionAudioDemoRoute", () => {
  it("has a speaker beside the question and each option, outside the radio group's Tab stop", () => {
    render(<QuestionAudioDemoRoute />);
    expect(screen.getByRole("button", { name: "Listen to the question" })).not.toHaveAttribute("tabindex", "-1");
    for (const letter of ["A", "B", "C", "D"]) {
      expect(screen.getByRole("button", { name: `Listen to option ${letter}` })).toHaveAttribute("tabindex", "-1");
    }
  });

  it("plays an option from its speaker or Ctrl+number without choosing it", async () => {
    const user = userEvent.setup();
    render(<QuestionAudioDemoRoute />);
    await user.click(screen.getByRole("button", { name: "Listen to option C" }));
    expect(await screen.findByRole("button", { name: "Stop option C" })).toBeInTheDocument();
    await user.keyboard("{Control>}2{/Control}");
    expect(await screen.findByRole("button", { name: "Stop option B" })).toBeInTheDocument();
    for (const radio of screen.getAllByRole("radio")) expect(radio).not.toBeChecked();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("button", { name: /^Stop / })).not.toBeInTheDocument();
  });
});
