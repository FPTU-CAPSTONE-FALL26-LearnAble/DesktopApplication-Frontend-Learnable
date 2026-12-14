/* SYNCED FROM learnable-web — do not edit in this repo.
   Edit src/shared/... in learnable-web and run pnpm sync:ui. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  PlantUmlWorkspace,
  RENDER_DELAY_MS,
  SAVE_DELAY_MS,
  type PlantUmlWorkspaceProps,
} from "../PlantUmlWorkspace";
import type { PlantUmlRenderResult, PlantUmlRenderer } from "../plantUmlRender";

// jsdom has no layout; CodeMirror measures text ranges after updates.
Range.prototype.getClientRects ??= () => [] as unknown as DOMRectList;
Range.prototype.getBoundingClientRect ??= () => new DOMRect();

const announce = vi.hoisted(() => vi.fn());
vi.mock("@/shared/a11y/announcer", () => ({ announce }));

const saved = "@startuml\nactor Student\nStudent -> (Borrow copy)\n@enduml";
const ok = (): PlantUmlRenderResult => ({ status: "ok", svg: new Blob(["<svg/>"]) });

let urls = 0;
beforeEach(() => {
  announce.mockClear();
  urls = 0;
  URL.createObjectURL = vi.fn(() => `blob:diagram-${++urls}`);
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => vi.useRealTimers());

function setup(props: Partial<PlantUmlWorkspaceProps> = {}) {
  const onCodeChange = vi.fn();
  const onRender = vi.fn<PlantUmlRenderer>(async () => ok());
  const view = render(
    <PlantUmlWorkspace
      questionNumber={2}
      questionCount={5}
      prompt={"A library lets a **Student** borrow a copy."}
      code={saved}
      onCodeChange={onCodeChange}
      onRender={onRender}
      layout="split"
      {...props}
    />,
  );
  return { onCodeChange, onRender, ...view };
}

const editor = () => screen.getByRole("textbox", { name: "PlantUML code editor" });

describe("PlantUmlWorkspace", () => {
  it("reads requirements, code and diagram as headed sections in that order", async () => {
    setup();
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual([
      "Requirements",
      "PlantUML code",
      "Diagram",
    ]);
    expect(
      screen.getByRole("heading", { level: 2, name: /Question 2 of 5 · Diagram \(PlantUML\) Requirements/ }),
    ).toBeInTheDocument();
    expect(screen.getByText("Student").tagName).toBe("STRONG");
    expect(await screen.findByRole("img", { name: "Diagram from your PlantUML code" })).toBeInTheDocument();
  });

  it("loads the saved code with line count, and explains how to leave the editor", async () => {
    setup();
    expect(editor()).toHaveTextContent("actor Student");
    expect(editor()).toHaveAccessibleDescription(/Press Escape, then Tab, to leave the editor/);
    expect(screen.getByText("Line 1, column 1 · 4 lines")).toBeInTheDocument();
    await screen.findByRole("img");
  });

  it("draws the saved code on arrival without announcing it", async () => {
    const { onRender } = setup();
    await screen.findByRole("img");
    expect(onRender).toHaveBeenCalledTimes(1);
    expect(onRender.mock.calls[0][0]).toBe(saved);
    expect(announce).not.toHaveBeenCalled();
  });

  it("draws on Ctrl+Enter and announces the result", async () => {
    const user = userEvent.setup();
    const { onRender } = setup();
    await screen.findByRole("img");
    await user.click(screen.getByRole("button", { name: /Draw diagram/ }));
    expect(onRender).toHaveBeenCalledTimes(2);
    expect(announce).toHaveBeenCalledWith("Diagram drawn.");
    fireEvent.keyDown(screen.getByRole("group", { name: "PlantUML question" }), { key: "Enter", ctrlKey: true });
    await act(async () => {});
    expect(onRender).toHaveBeenCalledTimes(3);
  });

  it("shows a syntax error with a way to the line, and keeps the last diagram as outdated", async () => {
    const user = userEvent.setup();
    const { onRender } = setup();
    await screen.findByRole("img", { name: "Diagram from your PlantUML code" });
    onRender.mockResolvedValueOnce({ status: "error", line: 3, message: "Syntax Error?" });
    await user.click(editor());
    await user.keyboard("{Control>}{End}{/Control}x");
    await user.click(screen.getByRole("button", { name: /Draw diagram/ }));
    expect(await screen.findByText("Error on line 3: Syntax Error?")).toBeInTheDocument();
    expect(announce).toHaveBeenCalledWith("Error on line 3: Syntax Error?");
    expect(screen.getByRole("button", { name: "Go to line 3" })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Diagram from your earlier PlantUML code" })).toBeInTheDocument();
    expect(screen.getByText("Shows your earlier code. Draw again to update it.")).toBeInTheDocument();
  });

  it("says the code is still saved when no diagram can be drawn", async () => {
    const onRender = vi.fn<PlantUmlRenderer>(async () => ({ status: "unavailable" }));
    setup({ onRender });
    expect(await screen.findByText("The diagram couldn't be drawn right now. Your code is still saved.")).toBeInTheDocument();
  });

  it("takes the answer with no preview when the host has no renderer", () => {
    setup({ onRender: undefined });
    expect(screen.getByText("Diagrams can't be drawn here. Your code is your answer and is still saved.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Draw diagram/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Diagram preview" })).not.toBeInTheDocument();
  });

  it("turns the preview off and stops drawing", async () => {
    const user = userEvent.setup();
    const { onRender } = setup();
    await screen.findByRole("img");
    const toggle = screen.getByRole("button", { name: "Diagram preview" });
    expect(toggle).toHaveAttribute("aria-pressed", "true");
    await user.click(toggle);
    expect(toggle).toHaveAttribute("aria-pressed", "false");
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Diagram" })).not.toBeInTheDocument();
    expect(screen.queryByRole("separator", { name: "Resize code and diagram" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Draw diagram/ }));
    expect(onRender).toHaveBeenCalledTimes(1);
  });

  it("saves the code exactly as typed after a pause, and redraws on its own", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const { onCodeChange, onRender } = setup();
    await screen.findByRole("img");
    await user.click(editor());
    await user.keyboard("{Control>}{End}{/Control}{Enter}  ");
    expect(onCodeChange).not.toHaveBeenCalled();
    await act(async () => {
      vi.advanceTimersByTime(Math.max(SAVE_DELAY_MS, RENDER_DELAY_MS));
    });
    expect(onCodeChange).toHaveBeenLastCalledWith(`${saved}\n  `);
    expect(onRender).toHaveBeenCalledTimes(2);
    expect(announce).not.toHaveBeenCalled();
  });

  it("switches between side by side and stacked, keeping a keyboard splitter each way", async () => {
    const user = userEvent.setup();
    setup();
    await screen.findByRole("img");
    const side = screen.getByRole("button", { name: "Side by side" });
    const stacked = screen.getByRole("button", { name: "Stacked" });
    expect(side).toHaveAttribute("aria-pressed", "true");
    const outer = screen.getByRole("separator", { name: "Resize requirements and answer" });
    expect(outer).toHaveAttribute("aria-orientation", "vertical");
    expect(outer).toHaveAttribute("aria-valuenow", "40");
    outer.focus();
    await user.keyboard("{ArrowRight}");
    expect(outer).toHaveAttribute("aria-valuenow", "45");
    await user.click(stacked);
    expect(stacked).toHaveAttribute("aria-pressed", "true");
    const stackedOuter = screen.getByRole("separator", { name: "Resize requirements and answer" });
    expect(stackedOuter).toHaveAttribute("aria-orientation", "horizontal");
    // Horizontal handles carry the bottom (answer) share: 100 - 45.
    expect(stackedOuter).toHaveAttribute("aria-valuenow", "55");
    expect(screen.getByRole("separator", { name: "Resize code and diagram" })).toHaveAttribute(
      "aria-orientation",
      "vertical",
    );
  });

  it("zooms the diagram in steps and back to fit", async () => {
    const user = userEvent.setup();
    setup();
    await screen.findByRole("img");
    expect(screen.getByText("Fit")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Zoom in" }));
    expect(screen.getByText("125%")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Fit to width" }));
    expect(screen.getByText("Fit")).toBeInTheDocument();
  });

  it("uses tabs in narrow space with no layout toggle, and names an error on the Diagram tab", async () => {
    const onRender = vi.fn<PlantUmlRenderer>(async () => ({ status: "error", line: 2, message: "" }));
    setup({ layout: "tabs", onRender });
    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual([
      "Requirements",
      "PlantUML code",
      expect.stringMatching(/^Diagram/),
    ]);
    expect(await screen.findByRole("tab", { name: "Diagram · Error on line 2." })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Stacked" })).not.toBeInTheDocument();
  });

  it("releases the diagram file when it leaves", async () => {
    const { unmount } = setup();
    await screen.findByRole("img");
    unmount();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:diagram-1");
  });

  it.each(["split", "tabs"] as const)("shows a Flag toggle button in %s layout when onToggleFlag is provided", async (layout) => {
    const user = userEvent.setup();
    const onToggleFlag = vi.fn();
    setup({ layout, flagged: true, onToggleFlag });
    const button = screen.getByRole("button", { name: "Flag" });
    expect(button).toHaveAttribute("aria-pressed", "true");
    expect(button).toHaveAttribute("data-size", "exam");
    await user.click(button);
    expect(onToggleFlag).toHaveBeenCalledTimes(1);
  });
});
