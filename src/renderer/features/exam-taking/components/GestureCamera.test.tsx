import { afterEach, describe, expect, it, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
import { createRef } from "react";
import { DEFAULT_GESTURE_SETTINGS } from "@shared/domain/gestures";
import type { GestureDebug } from "../hooks/useGestureInput";
import { GestureCamera, GESTURE_PREVIEW } from "./GestureCamera";

const settings = { ...DEFAULT_GESTURE_SETTINGS, minScore: 0.8, holdMs: 500 };

describe("GestureCamera", () => {
  afterEach(() => { vi.useRealTimers(); });

  it("is off in tests, so exam screens keep the hidden camera", () => {
    expect(GESTURE_PREVIEW).toBe(false);
  });

  it("keeps the camera hidden without a preview", () => {
    const { container } = render(<GestureCamera videoRef={createRef()} debug={null} settings={settings} cameraOn />);
    expect(container.querySelector("video")).toHaveClass("sr-only");
    expect(container.querySelector("aside")).toBeNull();
  });

  it("shows what the recognizer sees, measured against the configured settings", () => {
    vi.useFakeTimers();
    const debug = { current: { frame: null, frames: 0, lastAction: null } as GestureDebug };
    render(<GestureCamera videoRef={createRef()} debug={debug} settings={settings} cameraOn />);
    const frame = (at: number, score = 0.92) => ({ category: "Open_Palm", gesture: "OPEN_PALM", score, hand: "Right", inferenceMs: 18, at });
    debug.current.frame = frame(1000);
    act(() => { vi.advanceTimersByTime(100); });
    debug.current.frame = frame(1300);
    debug.current.lastAction = { action: "next", gesture: "OPEN_PALM", at: performance.now() };
    act(() => { vi.advanceTimersByTime(100); });
    const preview = screen.getByText("Gesture preview (development only)").closest("aside")!;
    expect(preview).toHaveAttribute("aria-hidden");
    expect(preview).toHaveTextContent("Open_Palm (OPEN_PALM)");
    expect(preview).toHaveTextContent("0.92 ≥ 0.8");
    expect(preview).toHaveTextContent("300 / 500 ms");
    expect(preview).toHaveTextContent("Bound tonext");
    expect(preview).toHaveTextContent("Right");
    expect(preview).toHaveTextContent("18 ms per frame");
    expect(preview).toHaveTextContent("next (OPEN_PALM)");
    // Below the threshold the pose does not count, so nothing is being held.
    debug.current.frame = frame(1400, 0.5);
    act(() => { vi.advanceTimersByTime(100); });
    expect(preview).toHaveTextContent("0.50 < 0.8");
    expect(preview).toHaveTextContent("0 / 500 ms");
  });

  it("says when the camera is off", () => {
    const debug = { current: { frame: null, frames: 0, lastAction: null } as GestureDebug };
    render(<GestureCamera videoRef={createRef()} debug={debug} settings={settings} cameraOn={false} />);
    expect(screen.getByText("Camera off")).toBeInTheDocument();
  });
});
