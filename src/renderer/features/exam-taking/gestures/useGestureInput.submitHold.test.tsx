import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { DEFAULT_GESTURE_SETTINGS } from "@shared/domain/gestures";
import { startGestureRecognition } from "@/lib/gesture/recognizer";
import type { SubmitHoldEvent } from "@/lib/gesture/submitHold";
import { cues } from "@/lib/audio/cues";
import { useGestureInput } from "./useGestureInput";

vi.mock("@/shared/a11y/announcer", () => ({ announce: vi.fn() }));
vi.mock("@/lib/gesture/recognizer", () => ({ startGestureRecognition: vi.fn() }));
vi.mock("@/lib/audio/cues", () => ({
  cues: { play: vi.fn(), startLoading: vi.fn(() => vi.fn()), startHold: vi.fn() },
}));

let hold: (event: SubmitHoldEvent) => void = () => {};
const stopTone = vi.fn();

beforeEach(() => {
  vi.mocked(startGestureRecognition).mockImplementation(async (opts) => {
    hold = opts.onSubmitHold ?? (() => {});
    return { stop: vi.fn() };
  });
  vi.mocked(cues.startHold).mockReturnValue(stopTone);
});
afterEach(() => { cleanup(); vi.clearAllMocks(); });

function Harness({ onSubmitHold }: { onSubmitHold?: () => void }) {
  const gesture = useGestureInput({ onAction: () => {}, onSubmitHold, settings: DEFAULT_GESTURE_SETTINGS });
  return <><video ref={gesture.videoRef} /><button type="button" onClick={gesture.toggle}>{gesture.mode}</button></>;
}

async function turnOn() {
  await userEvent.click(screen.getByRole("button", { name: "keyboard" }));
  await screen.findByRole("button", { name: "gesture" });
}

it("TC-F03-02: a fist let go after 2 seconds submits nothing; held 5 seconds it asks to submit", async () => {
  const onSubmitHold = vi.fn();
  render(<Harness onSubmitHold={onSubmitHold} />);
  await turnOn();

  act(() => hold("start"));
  expect(cues.startHold).toHaveBeenCalledWith(5000);
  act(() => hold("cancel"));
  expect(stopTone).toHaveBeenCalledTimes(1);
  expect(onSubmitHold).not.toHaveBeenCalled();

  act(() => hold("start"));
  act(() => hold("complete"));
  expect(onSubmitHold).toHaveBeenCalledTimes(1);
});

it("plays no tone and does nothing while the student may not submit", async () => {
  const view = render(<Harness />);
  await turnOn();
  act(() => hold("start"));
  expect(cues.startHold).not.toHaveBeenCalled();

  // Submitting becomes possible mid-hold: the hold that began silently still does not count.
  const onSubmitHold = vi.fn();
  view.rerender(<Harness onSubmitHold={onSubmitHold} />);
  act(() => hold("complete"));
  expect(onSubmitHold).not.toHaveBeenCalled();
});

it("cuts the tone short when gestures are turned off mid-hold", async () => {
  render(<Harness onSubmitHold={vi.fn()} />);
  await turnOn();
  act(() => hold("start"));
  await userEvent.click(screen.getByRole("button", { name: "gesture" }));
  expect(stopTone).toHaveBeenCalledTimes(1);
});
