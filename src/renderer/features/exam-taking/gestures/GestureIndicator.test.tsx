import { afterEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { GESTURE_NOTICE_AUTO_HIDE_MS, GestureIndicator } from "./GestureIndicator";

afterEach(() => {
  vi.useRealTimers();
  cleanup();
});

it.each([
  ["gesture", true, "Camera on"],
  ["keyboard", false, "Camera off"],
] as const)("renders a labeled Gesture input switch matching its visible text and camera state (%s)", (mode, checked, cameraText) => {
  render(<GestureIndicator mode={mode} starting={false} onToggle={vi.fn()} shortcut="Alt+G" />);
  const toggle = screen.getByRole("switch", { name: "Gesture input" });
  expect(toggle).toHaveAttribute("aria-checked", String(checked));
  expect(toggle).toHaveAttribute("aria-keyshortcuts", "Alt+G");
  expect(screen.getByText("Gesture input")).toBeVisible();
  expect(screen.getByText(cameraText)).toBeVisible();
});

it("toggles when clicking the visible label or the switch, and disables while starting", async () => {
  const user = userEvent.setup();
  const onToggle = vi.fn();
  const { rerender } = render(<GestureIndicator mode="keyboard" starting={false} onToggle={onToggle} />);

  await user.click(screen.getByText("Gesture input"));
  expect(onToggle).toHaveBeenCalledTimes(1);

  rerender(<GestureIndicator mode="keyboard" starting onToggle={onToggle} />);
  expect(screen.getByRole("switch", { name: "Gesture input" })).toBeDisabled();
});

it("hides the switch and shows keyboard-only mode when gesture input is not offered", () => {
  render(<GestureIndicator mode="keyboard" starting={false} onToggle={vi.fn()} offered={false} />);
  expect(screen.queryByRole("switch")).toBeNull();
  expect(screen.getByText("Input mode: Keyboard")).toBeVisible();
  expect(screen.getByText("Camera off")).toBeVisible();
});

it("renders the fallback notice out of header flow with a dismiss button when keyboard mode is active", async () => {
  const user = userEvent.setup();
  const onDismissNotice = vi.fn();
  render(
    <GestureIndicator
      mode="keyboard"
      starting={false}
      onToggle={vi.fn()}
      notice="Hand not detected. Keyboard input is now active."
      onDismissNotice={onDismissNotice}
    />,
  );

  const note = screen.getByRole("note");
  expect(note).toHaveTextContent("Hand not detected. Keyboard input is now active.");
  await user.click(screen.getByRole("button", { name: "Dismiss notice" }));
  expect(onDismissNotice).toHaveBeenCalledTimes(1);
});

it("auto-hides the floating fallback notice after 8 seconds, pausing while hovered or focused", () => {
  vi.useFakeTimers();
  const onDismissNotice = vi.fn();
  render(
    <GestureIndicator
      mode="keyboard"
      starting={false}
      onToggle={vi.fn()}
      notice="Hand not detected. Keyboard input is now active."
      onDismissNotice={onDismissNotice}
    />,
  );

  const note = screen.getByRole("note");
  fireEvent.mouseEnter(note);
  act(() => { vi.advanceTimersByTime(GESTURE_NOTICE_AUTO_HIDE_MS * 2); });
  expect(onDismissNotice).not.toHaveBeenCalled();

  const dismiss = screen.getByRole("button", { name: "Dismiss notice" });
  fireEvent.focus(dismiss);
  fireEvent.mouseLeave(note);
  act(() => { vi.advanceTimersByTime(GESTURE_NOTICE_AUTO_HIDE_MS * 2); });
  expect(onDismissNotice).not.toHaveBeenCalled();

  fireEvent.blur(dismiss);
  act(() => { vi.advanceTimersByTime(GESTURE_NOTICE_AUTO_HIDE_MS - 1); });
  expect(onDismissNotice).not.toHaveBeenCalled();

  act(() => { vi.advanceTimersByTime(1); });
  expect(onDismissNotice).toHaveBeenCalledTimes(1);
});
