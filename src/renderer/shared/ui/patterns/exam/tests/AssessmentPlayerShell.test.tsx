/* SYNCED FROM learnable-web — do not edit in this repo.
   Edit src/shared/... in learnable-web and run pnpm sync:ui. */
import { describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { AssessmentPlayerShell } from "../AssessmentPlayerShell";
import { expectNoAxeViolations } from "@/shared/ui/testing/expectNoAxeViolations";

describe("AssessmentPlayerShell", () => {
  it("renders the candidate, trailing slot, body and footer", () => {
    render(
      <AssessmentPlayerShell
        candidate={{ id: "C1", name: "Candidate" }}
        trailing={<span>Device check</span>}
        footer={<footer>Steps</footer>}
      >
        <main>Body</main>
      </AssessmentPlayerShell>,
    );
    expect(screen.getByText("C1 - Candidate")).toBeInTheDocument();
    expect(screen.getByText("Device check")).toBeInTheDocument();
    expect(screen.getByRole("main")).toHaveTextContent("Body");
    expect(screen.getByRole("contentinfo")).toHaveTextContent("Steps");
  });

  it("shows only the name while the student code is unknown", () => {
    render(
      <AssessmentPlayerShell candidate={{ id: "", name: "Candidate" }}>
        <main />
      </AssessmentPlayerShell>,
    );
    expect(screen.getByText("Candidate")).toBeInTheDocument();
    expect(screen.queryByText(/ - Candidate/)).not.toBeInTheDocument();
  });

  it("shows the status line only when given", () => {
    const { rerender } = render(
      <AssessmentPlayerShell candidate={{ id: "C1", name: "Candidate" }}>
        <main />
      </AssessmentPlayerShell>,
    );
    expect(screen.queryByText("Connected")).not.toBeInTheDocument();

    rerender(
      <AssessmentPlayerShell
        candidate={{ id: "C1", name: "Candidate" }}
        status="Connected"
      >
        <main />
      </AssessmentPlayerShell>,
    );
    expect(screen.getByText("Connected")).toBeInTheDocument();
  });

  it("renders a skip link targeting #main that focuses main without hash navigation", () => {
    render(
      <AssessmentPlayerShell candidate={{ id: "C1", name: "Candidate" }}>
        <main id="main">Body</main>
      </AssessmentPlayerShell>,
    );
    const skipLink = screen.getByRole("link", { name: /skip to main/i });
    expect(skipLink).toHaveAttribute("href", "#main");
    const clicked = fireEvent.click(skipLink);
    expect(clicked).toBe(false);
    expect(screen.getByRole("main")).toHaveFocus();
  });

  it("has no axe violations", async () => {
    const { container } = render(
      <AssessmentPlayerShell candidate={{ id: "C1", name: "Candidate" }}>
        <main>Body</main>
      </AssessmentPlayerShell>,
    );
    await expectNoAxeViolations(container);
  });
});
