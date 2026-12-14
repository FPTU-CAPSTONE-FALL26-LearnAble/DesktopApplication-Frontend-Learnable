/* SYNCED FROM learnable-web — do not edit in this repo.
   Edit src/shared/... in learnable-web and run pnpm sync:ui. */
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { Button } from "../button";
import { expectNoAxeViolations } from "@/shared/ui/testing/expectNoAxeViolations";

describe("Button primitive", () => {
  it("renders a button with text content", () => {
    render(<Button>Click me</Button>);
    const btn = screen.getByRole("button", { name: /click me/i });
    expect(btn).toBeInTheDocument();
  });

  it("honors explicit type='submit'", () => {
    render(<Button type="submit">Submit form</Button>);
    const btn = screen.getByRole("button", { name: /submit form/i });
    expect(btn).toHaveAttribute("type", "submit");
  });

  it("renders default and lg sizes", () => {
    const { rerender } = render(<Button size="default">Default Button</Button>);
    let btn = screen.getByRole("button", { name: /default button/i });
    expect(btn).toBeInTheDocument();

    rerender(<Button size="lg">Large Button</Button>);
    btn = screen.getByRole("button", { name: /large button/i });
    expect(btn).toBeInTheDocument();
  });

  it("styles settings rows from their state attributes, not from caller classes", () => {
    render(
      <div>
        <Button variant="option" size="row" role="radio" aria-checked="true">
          Radio row
        </Button>
        <Button variant="option-outline" size="row" aria-pressed="true">
          Toggle row
        </Button>
      </div>,
    );
    const radio = screen.getByRole("radio", { name: "Radio row" });
    const toggle = screen.getByRole("button", { name: "Toggle row" });

    // The selected look is keyed to the ARIA state, so it is never applied
    // unconditionally and cannot disagree with what a screen reader announces.
    expect(radio).toHaveClass("aria-checked:bg-player-accent-soft");
    expect(radio).not.toHaveClass("bg-player-accent-soft");
    expect(toggle).toHaveClass("aria-pressed:bg-player-accent-soft");
    expect(toggle).not.toHaveClass("bg-player-accent-soft");
    // Row size keeps the old 54px row with em padding that follows --text-scale.
    expect(radio).toHaveClass("min-h-[54px]", "py-[0.75em]", "px-5", "text-base");
  });

  it("styles a flagged question action from aria-pressed, not from caller classes", () => {
    render(
      <Button variant="question-action" size="exam" aria-pressed="true">
        Flagged
      </Button>,
    );
    const flag = screen.getByRole("button", { name: "Flagged" });
    expect(flag).toHaveClass(
      "border-[1.5px]",
      "border-input-border",
      "text-foreground",
      "aria-pressed:bg-player-flag",
      "aria-pressed:border-player-flag-border",
    );
    expect(flag).not.toHaveClass("bg-player-flag");
    expect(flag).toHaveAttribute("data-variant", "question-action");
  });

  it("has no axe violations", async () => {
    const { container } = render(
      <div>
        <Button variant="default">Default</Button>
        <Button variant="secondary">Secondary</Button>
        <Button variant="outline">Outline</Button>
        <Button variant="ghost">Ghost</Button>
        <Button variant="destructive">Destructive</Button>
      </div>,
    );
    await expectNoAxeViolations(container);
  });
});
