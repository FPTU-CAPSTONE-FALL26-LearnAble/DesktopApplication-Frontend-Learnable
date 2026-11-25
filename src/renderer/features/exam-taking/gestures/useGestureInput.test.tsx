import { afterEach, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { announce } from "@/shared/a11y/announcer";
import { DEFAULT_GESTURE_SETTINGS } from "@shared/domain/gestures";
import { useGestureInput } from "./useGestureInput";

vi.mock("@/shared/a11y/announcer", () => ({ announce: vi.fn() }));
vi.mock("@/lib/gesture/recognizer", () => ({ startGestureRecognition: vi.fn(async () => ({ stop: vi.fn() })) }));
afterEach(() => { cleanup(); vi.mocked(announce).mockClear(); });

function Harness() {
  const gesture = useGestureInput({ onAction: () => {}, settings: DEFAULT_GESTURE_SETTINGS });
  return <><video ref={gesture.videoRef} /><button type="button" onClick={gesture.toggle}>{gesture.mode}</button></>;
}

it("says the keyboard is back when the student turns gestures off, and nothing on unmount", async () => {
  const view = render(<Harness />);
  await userEvent.click(screen.getByRole("button", { name: "keyboard" }));
  await screen.findByRole("button", { name: "gesture" });
  expect(announce).toHaveBeenLastCalledWith("Camera on");
  await userEvent.click(screen.getByRole("button", { name: "gesture" }));
  await screen.findByRole("button", { name: "keyboard" });
  expect(announce).toHaveBeenLastCalledWith("Camera off. Input mode: Keyboard");
  await userEvent.click(screen.getByRole("button", { name: "keyboard" }));
  await screen.findByRole("button", { name: "gesture" });
  vi.mocked(announce).mockClear();
  act(() => view.unmount());
  expect(announce).not.toHaveBeenCalled();
});
