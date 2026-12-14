/* SYNCED FROM learnable-web — do not edit in this repo.
   Edit src/shared/... in learnable-web and run pnpm sync:ui. */
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { MultipleChoiceQuestion } from "@/shared/ui/patterns/exam/MultipleChoiceQuestion";
import { expectNoAxeViolations } from "@/shared/ui/testing/expectNoAxeViolations";

const options = [
  { id: "a", text: "First alternative" },
  { id: "b", text: "Second alternative" },
];

describe("MultipleChoiceQuestion", () => {
  it("places host actions beside the stem and options without answering", async () => {
    const user = userEvent.setup(); const changed = vi.fn(); const played = vi.fn();
    const { container } = render(<MultipleChoiceQuestion questionNumber={1} stem="With audio" value={null}
      options={options} onValueChange={changed}
      stemAction={<button type="button" onClick={() => played("stem")}>Listen to the question</button>}
      optionAction={(id) => id === "b"
        ? <button type="button" tabIndex={-1} onClick={() => played(id)}>Listen to option B</button>
        : null} />);
    await user.click(screen.getByRole("button", { name: "Listen to option B" }));
    await user.click(screen.getByRole("button", { name: "Listen to the question" }));
    expect(played.mock.calls).toEqual([["b"], ["stem"]]);
    expect(changed).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: /option A/ })).not.toBeInTheDocument();
    await expectNoAxeViolations(container);
  });

  it("selects the stable ID once on a short arrow press while moving focus", async () => {
    const user = userEvent.setup(); const changed = vi.fn();
    function Question() {
      const [answer, setAnswer] = useState("first");
      return <MultipleChoiceQuestion questionNumber={1} stem="Duplicate labels" value={answer}
        options={[{ id: "first", text: "Same label" }, { id: "second", text: "Same label" }]}
        onValueChange={(id) => { changed(id); setAnswer(id); }} />;
    }
    render(<Question />);
    await user.click(screen.getAllByRole("radio", { name: "Same label" })[0]);
    await user.keyboard("{ArrowDown}");
    expect(screen.getAllByRole("radio", { name: "Same label" })[1]).toBeChecked();
    await waitFor(() => expect(screen.getAllByRole("radio", { name: "Same label" })[1]).toHaveFocus());
    expect(changed).toHaveBeenCalledExactlyOnceWith("second");
  });

  it("supports Home/End and wraps past disabled alternatives", async () => {
    const user = userEvent.setup();
    function Question() {
      const [answer, setAnswer] = useState("a");
      return <MultipleChoiceQuestion questionNumber={1} stem="Keyboard options" value={answer}
        options={[options[0], { id: "disabled", text: "Unavailable", disabled: true }, options[1]]}
        onValueChange={setAnswer} />;
    }
    render(<Question />);
    await user.click(screen.getByRole("radio", { name: "First alternative" }));
    await user.keyboard("{Control>}{ArrowDown}{/Control}");
    expect(screen.getByRole("radio", { name: "First alternative" })).toBeChecked();
    await user.keyboard("{End}");
    expect(screen.getByRole("radio", { name: "Second alternative" })).toBeChecked();
    await waitFor(() => expect(screen.getByRole("radio", { name: "Second alternative" })).toHaveFocus());
    await user.keyboard("{ArrowDown}");
    expect(screen.getByRole("radio", { name: "First alternative" })).toBeChecked();
    await waitFor(() => expect(screen.getByRole("radio", { name: "First alternative" })).toHaveFocus());
    await user.keyboard("{End}{Home}");
    expect(screen.getByRole("radio", { name: "First alternative" })).toBeChecked();
    expect(screen.getByRole("radio", { name: "Unavailable" })).not.toBeChecked();
  });

  it("renders a controlled radio group and reports one selection", async () => {
    const onValueChange = vi.fn();
    const { container } = render(
      <MultipleChoiceQuestion
        questionNumber={1}
        stem="Which statement is correct?"
        options={options}
        value="a"
        onValueChange={onValueChange}
        onReset={vi.fn()}
      />,
    );

    expect(screen.getByRole("radio", { name: "First alternative" })).toBeChecked();
    expect(screen.getByRole("radio", { name: "First alternative" }).parentElement).toHaveClass("bg-player-accent-soft");
    fireEvent.click(screen.getByRole("radio", { name: "Second alternative" }));
    expect(onValueChange).toHaveBeenCalledWith("b");

    await expectNoAxeViolations(container);
  });

  it("supports an above image, reset, and flag control", () => {
    const onReset = vi.fn();
    const onToggleFlag = vi.fn();
    render(
      <MultipleChoiceQuestion
        questionNumber={2}
        stem="Choose one answer."
        image={{ src: "/example.png", alt: "A supporting diagram" }}
        imageLayout="above"
        options={options}
        value="a"
        onValueChange={vi.fn()}
        onReset={onReset}
        onToggleFlag={onToggleFlag}
      />,
    );

    expect(screen.getByRole("img", { name: "A supporting diagram" })).toHaveClass("w-full");
    fireEvent.click(screen.getByRole("button", { name: "Flag" }));
    fireEvent.click(screen.getByRole("button", { name: "Reset answer" }));
    expect(onToggleFlag).toHaveBeenCalledOnce();
    expect(onReset).toHaveBeenCalledOnce();
  });

  it("disables the choices and reset action", () => {
    render(
      <MultipleChoiceQuestion
        questionNumber={3}
        stem="Choose one answer."
        options={options}
        value={null}
        onValueChange={vi.fn()}
        onReset={vi.fn()}
        disabled
      />,
    );

    expect(screen.getByRole("radio", { name: "First alternative" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Reset answer" })).toBeDisabled();
  });

  it("shows a visible focus ring on the option label and keeps Flag's accessible name stable when toggled", () => {
    const { rerender } = render(
      <MultipleChoiceQuestion
        questionNumber={1}
        stem="Choose one answer."
        options={options}
        value={null}
        flagged={false}
        onValueChange={vi.fn()}
        onToggleFlag={vi.fn()}
      />,
    );

    const radio = screen.getByRole("radio", { name: "First alternative" });
    expect(radio.closest("label")?.className).toContain("has-[:focus-visible]:outline-3");

    const flagButton = screen.getByRole("button", { name: "Flag" });
    expect(flagButton).toHaveAttribute("aria-pressed", "false");

    rerender(
      <MultipleChoiceQuestion
        questionNumber={1}
        stem="Choose one answer."
        options={options}
        value={null}
        flagged
        onValueChange={vi.fn()}
        onToggleFlag={vi.fn()}
      />,
    );
    const flaggedButton = screen.getByRole("button", { name: "Flag" });
    expect(flaggedButton).toHaveAttribute("aria-pressed", "true");
  });
});
