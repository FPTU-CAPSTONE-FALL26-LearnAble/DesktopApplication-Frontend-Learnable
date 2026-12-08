import { describe, expect, it } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { PlantUmlWorkspaceDemoRoute } from "./PlantUmlWorkspaceDemoRoute";

// jsdom has no layout; CodeMirror measures text ranges after updates.
Range.prototype.getClientRects ??= () => [] as unknown as DOMRectList;
Range.prototype.getBoundingClientRect ??= () => new DOMRect();

function renderDemo() {
  return render(
    <MemoryRouter>
      <PlantUmlWorkspaceDemoRoute />
    </MemoryRouter>,
  );
}

describe("PlantUmlWorkspaceDemoRoute", () => {
  it("opens on a PlantUML question with the code, the diagram and the question strip", () => {
    renderDemo();
    expect(screen.getByRole("heading", { name: "PlantUML code" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Diagram" })).toBeInTheDocument();
    const strip = screen.getByRole("navigation", { name: "Question navigation" });
    expect(within(strip).getAllByRole("button")).toHaveLength(4);
    expect(within(strip).getAllByRole("button")[0]).toHaveAttribute("aria-current", "step");
    expect(screen.queryByRole("complementary", { name: "All questions" })).not.toBeInTheDocument();
  });

  it("asks for confirmation before submitting from the review screen", async () => {
    const user = userEvent.setup();
    renderDemo();

    await user.click(screen.getByRole("button", { name: "Review and submit" }));
    await user.click(screen.getAllByRole("button", { name: "Finish & submit" })[0]);
    expect(screen.getByRole("dialog", { name: "Submit this attempt?" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Confirm submission" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "PlantUML code" })).toBeInTheDocument();
  });
});
