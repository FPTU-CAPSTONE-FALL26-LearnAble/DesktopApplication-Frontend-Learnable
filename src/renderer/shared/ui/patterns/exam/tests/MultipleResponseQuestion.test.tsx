/* SYNCED FROM learnable-web — do not edit in this repo.
   Edit src/shared/... in learnable-web and run pnpm sync:ui. */
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MultipleResponseQuestion } from "@/shared/ui/patterns/exam/MultipleResponseQuestion";
import { expectNoAxeViolations } from "@/shared/ui/testing/expectNoAxeViolations";

const options = [
  { id: "a", text: "First alternative" },
  { id: "b", text: "Second alternative" },
  { id: "c", text: "Third alternative" },
];

describe("MultipleResponseQuestion", () => {
  it("places host actions beside the stem and options without ticking them", async () => {
    const onSelectionChange = vi.fn(); const played = vi.fn();
    const { container } = render(
      <MultipleResponseQuestion questionNumber={2} stem="With audio" options={options} selectedOptionIds={[]}
        onSelectionChange={onSelectionChange}
        stemAction={<button type="button">Listen to the question</button>}
        optionAction={(id) => <button type="button" tabIndex={-1} onClick={() => played(id)}>Listen to {id}</button>} />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Listen to c" }));
    expect(played).toHaveBeenCalledWith("c");
    expect(onSelectionChange).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Listen to the question" })).toBeInTheDocument();
    await expectNoAxeViolations(container);
  });

  it("renders a labelled checkbox group and reports selection changes", async () => {
    const onSelectionChange = vi.fn();
    const { container } = render(
      <MultipleResponseQuestion
        questionNumber={6}
        stem="Which statements are correct?"
        options={options}
        selectedOptionIds={["a"]}
        onSelectionChange={onSelectionChange}
        onReset={vi.fn()}
      />,
    );

    expect(screen.getByRole("group", { name: "Select one or more alternatives" })).toBeInTheDocument();
    const selectedCheckbox = screen.getByRole("checkbox", { name: "First alternative" });
    expect(selectedCheckbox).toBeChecked();
    expect(selectedCheckbox.parentElement).toHaveClass("bg-player-accent-soft");
    expect(screen.getByRole("checkbox", { name: "Second alternative" }).parentElement).toHaveClass("hover:bg-muted/50");
    expect(screen.getByText("First alternative")).toHaveClass("select-text");

    fireEvent.click(screen.getByRole("checkbox", { name: "Second alternative" }));
    expect(onSelectionChange).toHaveBeenCalledWith("b", true);

    await expectNoAxeViolations(container);
  });

  it("renders an optional full-width image above the stem and resets the current response", () => {
    const onReset = vi.fn();
    render(
      <MultipleResponseQuestion
        questionNumber={2}
        stem="Choose all applicable answers."
        image={{ src: "/example.png", alt: "A supporting diagram" }}
        imageLayout="above"
        options={options}
        selectedOptionIds={["a", "c"]}
        onSelectionChange={vi.fn()}
        onReset={onReset}
      />,
    );

    expect(screen.getByRole("img", { name: "A supporting diagram" })).toHaveClass("w-full");
    fireEvent.click(screen.getByRole("button", { name: "Reset answer" }));
    expect(onReset).toHaveBeenCalledOnce();
  });

  it("exposes an optional bookmark control for flagging", () => {
    const onToggleFlag = vi.fn();
    render(
      <MultipleResponseQuestion
        questionNumber={4}
        stem="Choose all applicable answers."
        options={options}
        selectedOptionIds={[]}
        onSelectionChange={vi.fn()}
        onReset={vi.fn()}
        onToggleFlag={onToggleFlag}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Flag" }));
    expect(onToggleFlag).toHaveBeenCalledOnce();
  });

  it("disables choices and reset when the question is unavailable", () => {
    render(
      <MultipleResponseQuestion
        questionNumber={3}
        stem="Choose all applicable answers."
        options={options}
        selectedOptionIds={[]}
        onSelectionChange={vi.fn()}
        onReset={vi.fn()}
        disabled
      />,
    );

    expect(screen.getByRole("checkbox", { name: "First alternative" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Reset answer" })).toBeDisabled();
  });
});
