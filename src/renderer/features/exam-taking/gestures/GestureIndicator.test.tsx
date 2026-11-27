import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { examPlayer } from "@/strings";
import { GestureIndicator } from "./GestureIndicator";

afterEach(cleanup);

it.each([["gesture", "true"], ["keyboard", "false"]] as const)("keeps one name for the gesture switch and says whether it is on (%s)", (mode, pressed) => {
  render(<GestureIndicator mode={mode} starting={false} onToggle={vi.fn()} />);
  const toggle = screen.getByRole("button", { name: examPlayer.gestureToggle });
  expect(toggle).toHaveAttribute("aria-pressed", pressed);
  // The name is the visible text, so voice control users can say what they see (WCAG 2.5.3).
  expect(toggle).not.toHaveAttribute("aria-label");
  expect(toggle).toHaveTextContent(examPlayer.gestureToggle);
});
