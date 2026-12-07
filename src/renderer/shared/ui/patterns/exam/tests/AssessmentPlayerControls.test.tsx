/* SYNCED FROM learnable-web — do not edit in this repo.
   Edit src/shared/... in learnable-web and run pnpm sync:ui. */
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AssessmentPlayerContrastOptions, type ContrastOption } from "../AssessmentPlayerContrastOptions";
import { AssessmentPlayerTextSizeOptions, type TextScaleOption } from "../AssessmentPlayerTextSizeOptions";
import { AssessmentPlayerOptions } from "../AssessmentPlayerOptions";
import { QuestionPager } from "../QuestionPager";
import { QuestionContentsTable } from "../QuestionContentsTable";

function Contrast() {
  const [value, setValue] = useState<ContrastOption>("default");
  return <AssessmentPlayerContrastOptions value={value} onChange={setValue} />;
}

function TextSize() {
  const [value, setValue] = useState<TextScaleOption>(100);
  return <AssessmentPlayerTextSizeOptions value={value} onChange={setValue} />;
}

describe("player option radio groups", () => {
  it("make only the checked contrast option a Tab stop, and arrows move and select with wrapping", async () => {
    const user = userEvent.setup();
    render(<Contrast />);
    const group = screen.getByRole("radiogroup", { name: "Contrast" });
    expect(group).toBeInTheDocument();
    const radios = screen.getAllByRole("radio");
    const [first, second, , last] = radios;
    expect(radios.map((radio) => radio.tabIndex)).toEqual([0, -1, -1, -1]);

    await user.tab();
    expect(first).toHaveFocus();
    await user.keyboard("{ArrowDown}");
    expect(second).toHaveFocus();
    expect(second).toBeChecked();
    expect(radios.map((radio) => radio.tabIndex)).toEqual([-1, 0, -1, -1]);
    await user.keyboard("{ArrowRight}{ArrowRight}{ArrowRight}");
    expect(first).toHaveFocus();
    expect(first).toBeChecked();
    await user.keyboard("{ArrowUp}");
    expect(last).toHaveFocus();
    expect(last).toBeChecked();
    await user.keyboard("{ArrowLeft}");
    expect(radios[2]).toBeChecked();
  });

  it("go to the first and last text size with Home and End", async () => {
    const user = userEvent.setup();
    render(<TextSize />);
    const radios = screen.getAllByRole("radio");
    await user.tab();
    expect(radios[0]).toHaveFocus();
    await user.keyboard("{End}");
    expect(radios.at(-1)).toHaveFocus();
    expect(radios.at(-1)).toBeChecked();
    await user.keyboard("{Home}");
    expect(radios[0]).toHaveFocus();
    expect(radios[0]).toBeChecked();
  });
});

describe("remaining-time toggle", () => {
  it.each([[undefined, "false"], ["remainingTime", "true"]] as const)("says whether the remaining time is hidden (%s)", (selectedSetting, pressed) => {
    render(<AssessmentPlayerOptions open onOpenChange={() => {}} onSelectSetting={vi.fn()} selectedSetting={selectedSetting} />);
    expect(screen.getByRole("button", { name: "Hide or show remaining time" })).toHaveAttribute("aria-pressed", pressed);
  });
});

describe("options sub-view", () => {
  it("gives Back to options the exam size, so it meets 44px and grows with text", async () => {
    const user = userEvent.setup();
    render(<AssessmentPlayerOptions open onOpenChange={() => {}} onSelectSetting={vi.fn()} onContrastChange={vi.fn()} />);
    await user.click(screen.getByRole("button", { name: /^Contrast/ }));
    expect(screen.getByRole("button", { name: "Back to options" })).toHaveAttribute("data-size", "exam");
  });
});

describe("question pager", () => {
  it("adds no empty Tab stop before Previous and Next, and renders no footer", async () => {
    const user = userEvent.setup();
    render(<QuestionPager currentIndex={0} questionCount={1} view="question" onGoTo={() => {}} onViewChange={() => {}} />);
    const navigation = screen.getByRole("navigation", { name: "Previous / next question" });
    expect(navigation).not.toHaveAttribute("tabindex");
    await user.tab();
    expect(screen.getByRole("button", { name: "Previous" })).toHaveFocus();
    expect(screen.queryByRole("group", { name: "Question navigation" })).not.toBeInTheDocument();
    expect(screen.queryByRole("contentinfo")).not.toBeInTheDocument();
  });

  it("keeps the button's focus ring on Previous and Next", () => {
    render(<QuestionPager currentIndex={1} questionCount={3} view="question" onGoTo={() => {}} onViewChange={() => {}} />);
    for (const name of ["Previous", "Next"]) {
      const button = screen.getByRole("button", { name });
      // Buttons draw focus with a ring (they set outline-none), so removing it hides keyboard focus.
      expect(button.className).toContain("focus-visible:ring-3");
      expect(button.className).not.toContain("focus-visible:ring-0");
    }
  });
});

describe("question contents table", () => {
  it("sizes its column headers from the text scale, not fixed pixels", () => {
    render(
      <QuestionContentsTable
        questions={[]}
        visibleQuestions={[]}
        answers={{}}
        flagged={[]}
        onOpenQuestion={() => {}}
      />,
    );
    for (const header of screen.getAllByRole("columnheader")) {
      expect(header.className).not.toMatch(/text-\[\d+px\]/);
      expect(header).toHaveAttribute("scope", "col");
    }
  });

  it("keeps native row semantics and exposes a real button control per row", async () => {
    const user = userEvent.setup();
    const onOpenQuestion = vi.fn();
    const questions = [{ id: "q1", kind: "single" as const, title: "Multiple choice", prompt: "Q1" }];
    render(
      <QuestionContentsTable
        questions={questions}
        visibleQuestions={questions}
        answers={{}}
        flagged={[]}
        onOpenQuestion={onOpenQuestion}
      />,
    );

    const rows = screen.getAllByRole("row");
    expect(rows).toHaveLength(2);
    expect(rows[1]).not.toHaveAttribute("role", "button");
    expect(rows[1]).not.toHaveAttribute("tabindex");

    const openBtn = screen.getByRole("button", { name: "1 Unattempted Multiple choice" });
    expect(openBtn.tagName).toBe("BUTTON");
    await user.click(openBtn);
    expect(onOpenQuestion).toHaveBeenCalledWith(0);
  });
});

describe("keyboard and gestures view", () => {
  const controls = {
    keyboard: [{ action: "Next question", keys: ["Ctrl", "Shift", "N"] }],
    gestures: [{ action: "Next question", gesture: "Open palm" }],
    notes: ["The camera is off, so gestures cannot be used right now."],
  };

  it("is offered in the menu with its key, and lists each shortcut and gesture as a table row", async () => {
    const user = userEvent.setup();
    render(<AssessmentPlayerOptions open onOpenChange={() => {}} controls={controls} controlsShortcut="F1" />);
    const row = screen.getByRole("button", { name: "Keyboard and gestures" });
    expect(row).toHaveAttribute("aria-keyshortcuts", "F1");
    await user.click(row);

    expect(screen.getByRole("dialog", { name: "Keyboard and gestures" })).toBeInTheDocument();
    const helpScroll = screen.getByRole("region", { name: "Keyboard and gestures" });
    expect(helpScroll).toHaveAttribute("tabindex", "0");
    const keyboard = screen.getByRole("table", { name: "Keyboard shortcuts" });
    expect(within(keyboard).getByRole("row", { name: "Next question Ctrl + Shift + N" })).toBeInTheDocument();
    const gestures = screen.getByRole("table", { name: "Hand gestures" });
    expect(within(gestures).getByRole("row", { name: "Next question Open palm" })).toBeInTheDocument();
    expect(screen.getByText("The camera is off, so gestures cannot be used right now.")).toBeInTheDocument();
    expect(screen.getByText("Submitting always asks you to confirm first.")).toBeInTheDocument();
  });

  it("says so when the student has no shortcuts and gestures are off", () => {
    render(<AssessmentPlayerOptions open onOpenChange={() => {}} view="controls" controls={{ keyboard: [], gestures: null }} />);
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(screen.getByText(/You have no keyboard shortcuts of your own/)).toBeInTheDocument();
    expect(screen.getByText("Hand gestures are off for this exam.")).toBeInTheDocument();
  });

  it("opens on the view the host asks for, and goes back to the menu when closed", async () => {
    const user = userEvent.setup();
    const onViewChange = vi.fn();
    const onOpenChange = vi.fn();
    render(<AssessmentPlayerOptions open onOpenChange={onOpenChange} view="controls" onViewChange={onViewChange} controls={controls} />);
    expect(screen.getByRole("heading", { name: "Keyboard and gestures" })).toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(onViewChange).toHaveBeenCalledWith("menu");
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("is not offered without controls", () => {
    render(<AssessmentPlayerOptions open onOpenChange={() => {}} />);
    expect(screen.queryByRole("button", { name: "Keyboard and gestures" })).not.toBeInTheDocument();
  });
});
