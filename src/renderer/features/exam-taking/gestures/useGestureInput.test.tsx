import { afterEach, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { announce } from "@/shared/a11y/announcer";
import { startGestureRecognition } from "@/lib/gesture/recognizer";
import { DEFAULT_GESTURE_SETTINGS } from "@shared/domain/gestures";
import { useGestureInput } from "./useGestureInput";

vi.mock("@/shared/a11y/announcer", () => ({ announce: vi.fn() }));
vi.mock("@/lib/gesture/recognizer", () => ({ startGestureRecognition: vi.fn(async () => ({ stop: vi.fn() })) }));
afterEach(() => { cleanup(); vi.mocked(announce).mockClear(); });

function Harness() {
  const gesture = useGestureInput({ onAction: () => {}, settings: DEFAULT_GESTURE_SETTINGS });
  return <>
    <video ref={gesture.videoRef} />
    <button type="button" onClick={gesture.toggle}>{gesture.mode}</button>
    {gesture.fallbackNotice ? <p data-testid="notice">{gesture.fallbackNotice}</p> : null}
  </>;
}

it("says the keyboard is back when the student turns gestures off, and nothing on unmount", async () => {
  const view = render(<Harness />);
  await userEvent.click(screen.getByRole("button", { name: "keyboard" }));
  await screen.findByRole("button", { name: "gesture" });
  expect(announce).toHaveBeenLastCalledWith("Camera on. Input mode: Gesture");
  await userEvent.click(screen.getByRole("button", { name: "gesture" }));
  await screen.findByRole("button", { name: "keyboard" });
  expect(announce).toHaveBeenLastCalledWith("Camera off. Input mode: Keyboard");
  await userEvent.click(screen.getByRole("button", { name: "keyboard" }));
  await screen.findByRole("button", { name: "gesture" });
  vi.mocked(announce).mockClear();
  act(() => view.unmount());
  expect(announce).not.toHaveBeenCalled();
});

it("falls back to keyboard input and announces MSG15 when no hand is detected or the camera is covered", async () => {
  const stop = vi.fn();
  let onHandLost: (() => void) | undefined;
  vi.mocked(startGestureRecognition).mockImplementationOnce(async (opts) => {
    onHandLost = opts.onHandLost;
    return { stop };
  });

  render(<Harness />);
  await userEvent.click(screen.getByRole("button", { name: "keyboard" }));
  await screen.findByRole("button", { name: "gesture" });
  vi.mocked(announce).mockClear();

  act(() => { onHandLost?.(); });

  await screen.findByRole("button", { name: "keyboard" });
  expect(stop).toHaveBeenCalledOnce();
  expect(announce).toHaveBeenCalledWith("Hand not detected. Keyboard input is now active.", { assertive: true });
  expect(screen.getByTestId("notice")).toHaveTextContent("Hand not detected. Keyboard input is now active.");

  // Re-enabling gestures clears the fallback notice.
  await userEvent.click(screen.getByRole("button", { name: "keyboard" }));
  await screen.findByRole("button", { name: "gesture" });
  expect(screen.queryByTestId("notice")).toBeNull();
});

it("shows and announces the fallback notice when camera recognition is unavailable", async () => {
  vi.mocked(startGestureRecognition).mockRejectedValueOnce(new Error("no camera"));

  render(<Harness />);
  await userEvent.click(screen.getByRole("button", { name: "keyboard" }));

  expect(await screen.findByTestId("notice")).toHaveTextContent("Camera recognition is unavailable — use the keyboard");
  expect(announce).toHaveBeenCalledWith("Camera recognition is unavailable — use the keyboard", { assertive: true });
});
