import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { GestureIndicator } from "./GestureIndicator";

afterEach(cleanup);

it.each([["gesture", "true"], ["keyboard", "false"]] as const)("keeps one name for the gesture switch and says whether it is on (%s)", (mode, pressed) => {
  render(<GestureIndicator mode={mode} starting={false} onToggle={vi.fn()} />);
  expect(screen.getByRole("button", { name: "Gesture input" })).toHaveAttribute("aria-pressed", pressed);
});
