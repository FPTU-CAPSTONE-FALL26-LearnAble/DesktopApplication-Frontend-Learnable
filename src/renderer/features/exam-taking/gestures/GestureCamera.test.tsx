import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createRef } from "react";
import { DEFAULT_GESTURE_SETTINGS } from "@shared/domain/gestures";
import { GESTURE_PREVIEW, type GestureDebug } from "./model";
import { GestureCamera } from "./GestureCamera";

const settings = { ...DEFAULT_GESTURE_SETTINGS, minScore: 0.8, holdMs: 500 };

describe("GestureCamera", () => {
  afterEach(() => { cleanup(); vi.useRealTimers(); });

  it("keeps the development readout off in tests", () => {
    expect(GESTURE_PREVIEW).toBe(false);
  });

  it("hides the webcam window when gesture mode is off", () => {
    const { container } = render(<GestureCamera videoRef={createRef()} debug={null} settings={settings} cameraOn={false} />);
    expect(container.querySelector("video")).toHaveClass("sr-only");
    expect(screen.queryByRole("complementary", { name: "Hand gesture camera" })).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("shows a student-facing mirrored webcam window while gesture mode is on", () => {
    const { container } = render(<GestureCamera videoRef={createRef()} debug={null} settings={settings} cameraOn />);
    const region = screen.getByRole("complementary", { name: "Hand gesture camera" });
    expect(region).toBeInTheDocument();
    expect(region).not.toHaveTextContent("development only");
    expect(screen.getByText("Gesture camera")).toHaveClass("text-base");
    const hideButton = screen.getByRole("button", { name: "Hide camera preview" });
    expect(hideButton).toHaveClass("text-base");
    expect(hideButton.querySelector("svg")).toBeNull();
    const video = container.querySelector("video")!;
    expect(video).not.toHaveClass("sr-only");
    expect(video).toHaveClass("-scale-x-100");
  });

  it("collapses and expands without unmounting the video element", async () => {
    const user = userEvent.setup();
    const videoRef = createRef<HTMLVideoElement>();
    render(<GestureCamera videoRef={videoRef} debug={null} settings={settings} cameraOn />);
    const videoBefore = videoRef.current;
    expect(videoBefore).not.toBeNull();
    expect(videoBefore).not.toHaveClass("sr-only");

    await user.click(screen.getByRole("button", { name: "Hide camera preview" }));
    expect(videoRef.current).toBe(videoBefore);
    expect(videoRef.current).toHaveClass("sr-only");
    const showButton = screen.getByRole("button", { name: "Show camera preview" });
    expect(showButton).toHaveAttribute("aria-expanded", "false");

    await user.click(showButton);
    expect(videoRef.current).toBe(videoBefore);
    expect(videoRef.current).not.toHaveClass("sr-only");
    expect(screen.getByRole("button", { name: "Hide camera preview" })).toHaveAttribute("aria-expanded", "true");
  });

  it("keeps the same video element mounted when gesture mode turns on and off", () => {
    const videoRef = createRef<HTMLVideoElement>();
    const { rerender } = render(<GestureCamera videoRef={videoRef} debug={null} settings={settings} cameraOn={false} />);
    const initialVideo = videoRef.current;
    expect(initialVideo).not.toBeNull();

    rerender(<GestureCamera videoRef={videoRef} debug={null} settings={settings} cameraOn />);
    expect(videoRef.current).toBe(initialVideo);
    expect(videoRef.current).not.toHaveClass("sr-only");

    rerender(<GestureCamera videoRef={videoRef} debug={null} settings={settings} cameraOn={false} />);
    expect(videoRef.current).toBe(initialVideo);
    expect(videoRef.current).toHaveClass("sr-only");
  });

  it("shows the detected gesture, confidence percentage, and mapped action in student mode", () => {
    vi.useFakeTimers();
    const status = { current: { frame: null, frames: 0, lastAction: null } as GestureDebug };
    const { container } = render(<GestureCamera videoRef={createRef()} status={status} debug={null} settings={settings} cameraOn />);
    const region = screen.getByRole("complementary", { name: "Hand gesture camera" });
    const bar = () => container.querySelector<HTMLElement>("[data-slot='confidence-bar']")!;
    expect(region).toHaveTextContent("No hand");
    expect(region).toHaveTextContent("—");

    // When confidence hits the threshold, the bar fills to 100%, drains to 0%, then repeats.
    status.current.frame = { category: "Open_Palm", gesture: "OPEN_PALM", score: 0.92, hand: "Right", inferenceMs: 16, at: 1000 };
    act(() => { vi.advanceTimersByTime(50); });
    expect(region).toHaveTextContent("Open palm");
    expect(region).toHaveTextContent("92%");
    expect(region).toHaveTextContent("Next question");
    expect(bar().style.width).toBe("100%");

    // Draining toward 0% during the cooldown cycle (1200ms period, 1080ms drain).
    act(() => { vi.advanceTimersByTime(550); });
    const midWidth = Number.parseInt(bar().style.width, 10);
    expect(midWidth).toBeGreaterThan(0);
    expect(midWidth).toBeLessThan(100);

    // Reaches 0% near the end of the cycle.
    act(() => { vi.advanceTimersByTime(550); });
    expect(bar().style.width).toBe("0%");

    // Repeats back to full on the next cycle.
    act(() => { vi.advanceTimersByTime(100); });
    expect(bar().style.width).toBe("100%");

    status.current.frame = { category: "None", gesture: null, score: 0.4, hand: "Right", inferenceMs: 16, at: 2300 };
    act(() => { vi.advanceTimersByTime(50); });
    expect(region).toHaveTextContent("None");
    expect(region).not.toHaveTextContent("40%");
    expect(bar().style.width).toBe("0%");
  });

  it("shows what the recognizer sees in development mode, measured against the configured settings", () => {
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

  it("says when the camera is off in development mode", () => {
    const debug = { current: { frame: null, frames: 0, lastAction: null } as GestureDebug };
    render(<GestureCamera videoRef={createRef()} debug={debug} settings={settings} cameraOn={false} />);
    expect(screen.getByText("Camera off")).toBeInTheDocument();
  });
});
