import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { useHeadingContext, type HeadingParts } from "./useHeadingContext";

function Screen({ parts, notice }: { parts: HeadingParts | null; notice?: boolean }) {
  useHeadingContext(parts);
  return (
    <main>
      <h1 aria-describedby="own">Sign in</h1>
      <span id="own">Step 1 of 5</span>
      {notice ? <p id="notice">Your sign-in ended.</p> : null}
      <p id="lead">Enter your email and password.</p>
    </main>
  );
}

const heading = () => screen.getByRole("heading", { level: 1 });

describe("useHeadingContext", () => {
  afterEach(cleanup);

  it("focuses the heading and describes it by the visible text, after what it already had", () => {
    render(<Screen parts={[{ id: "lead" }]} />);
    expect(heading()).toHaveFocus();
    expect(heading()).toHaveAttribute("aria-describedby", "own lead");
    expect(heading()).toHaveAccessibleDescription("Step 1 of 5 Enter your email and password.");
    expect(document.querySelectorAll("span[hidden]")).toHaveLength(0);
  });

  it("adds hidden text only for words not on the screen, in speaking order", () => {
    render(<Screen parts={[{ id: "lead" }, false, { text: "Press Ctrl+5 to hear this again." }]} />);
    expect(heading()).toHaveAccessibleDescription("Step 1 of 5 Enter your email and password. Press Ctrl+5 to hear this again.");
    expect(document.querySelectorAll("span[hidden]")).toHaveLength(1);
  });

  it("follows the parts as they change, and gives back only the heading's own description", () => {
    const { rerender, unmount } = render(<Screen parts={[{ text: "Checking." }, { id: "lead" }]} />);
    rerender(<Screen notice parts={[{ id: "notice" }, { id: "lead" }]} />);
    expect(heading()).toHaveAccessibleDescription("Step 1 of 5 Your sign-in ended. Enter your email and password.");
    expect(document.querySelectorAll("span[hidden]")).toHaveLength(0);
    const h1 = heading();
    unmount();
    expect(h1).toHaveAttribute("aria-describedby", "own");
  });
});
