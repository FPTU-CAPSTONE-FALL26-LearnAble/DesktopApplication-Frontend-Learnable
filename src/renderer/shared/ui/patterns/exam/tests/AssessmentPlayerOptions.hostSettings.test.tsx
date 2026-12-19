/* SYNCED FROM learnable-web — do not edit in this repo.
   Edit src/shared/... in learnable-web and run pnpm sync:ui. */
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AssessmentPlayerOptions } from "../AssessmentPlayerOptions";

const hostSwitch = <label>
  <input type="checkbox" role="switch" /> Read questions aloud when opened
</label>;

describe("Options host settings", () => {
  it("shows the host's own settings in the menu, where Tab reaches them", async () => {
    const user = userEvent.setup();
    render(<AssessmentPlayerOptions open onOpenChange={vi.fn()} onContrastChange={vi.fn()} hostSettings={hostSwitch} />);
    const host = screen.getByRole("switch", { name: "Read questions aloud when opened" });
    for (let i = 0; i < 10 && document.activeElement !== host; i++) await user.tab();
    expect(host).toHaveFocus();
  });

  it("hides them once a view the menu opens is showing", async () => {
    const user = userEvent.setup();
    render(<AssessmentPlayerOptions open onOpenChange={vi.fn()} onContrastChange={vi.fn()} hostSettings={hostSwitch} />);
    await user.click(screen.getByRole("button", { name: /Contrast/ }));
    expect(screen.queryByRole("switch")).toBeNull();
  });

  it("shows nothing extra when the host has none", () => {
    render(<AssessmentPlayerOptions open onOpenChange={vi.fn()} />);
    expect(screen.queryByRole("switch")).toBeNull();
  });
});
