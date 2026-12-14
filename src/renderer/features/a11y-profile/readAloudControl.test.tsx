import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { readAloudControl as t } from "@/strings";
import { a11ySettingsStore } from "./store/a11ySettings";
import { _resetStartHint, isReadAloudPauseShortcut, isReadAloudShortcut, startReadAloudShortcut, useReadAloudStartHint } from "./readAloudControl";
import { TwoVoicesNotice } from "./TwoVoicesNotice";

const announce = vi.hoisted(() => vi.fn());
vi.mock("@/shared/a11y/announcer", () => ({ announce }));

let speak: ReturnType<typeof vi.fn>;
let synthState: { speaking: boolean; paused: boolean; pause: ReturnType<typeof vi.fn>; resume: ReturnType<typeof vi.fn> };
beforeEach(() => {
  speak = vi.fn();
  const pause = vi.fn(() => { synthState.paused = true; });
  const resume = vi.fn(() => { synthState.paused = false; });
  synthState = { speaking: false, paused: false, pause, resume };
  vi.stubGlobal("speechSynthesis", {
    speak,
    cancel: vi.fn(() => { synthState.speaking = false; synthState.paused = false; }),
    pause,
    resume,
    get speaking() { return synthState.speaking; },
    get paused() { return synthState.paused; },
  });
  vi.stubGlobal("SpeechSynthesisUtterance", class { lang = ""; rate = 1; constructor(public text: string) {} });
  announce.mockClear();
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); a11ySettingsStore.setState({ readAloud: false }); _resetStartHint(); });
const spoken = () => speak.mock.calls.map(([utterance]) => (utterance as { text: string }).text);

/** A screen reader check the test controls, shaped like watchScreenReader. */
function fakeReader(initial: boolean) {
  const listeners = new Set<(active: boolean) => void>();
  const watch = (listener: (active: boolean) => void) => { listeners.add(listener); listener(initial); return () => { listeners.delete(listener); }; };
  return { watch, set: (active: boolean) => listeners.forEach((listener) => listener(active)) };
}

describe("Alt+R", () => {
  it("is Alt+R by physical key only", () => {
    const key = { code: "KeyR", altKey: true, ctrlKey: false, shiftKey: false, metaKey: false };
    expect(isReadAloudShortcut(key)).toBe(true);
    expect(isReadAloudShortcut({ ...key, shiftKey: true })).toBe(false); // Alt+Shift switches the input language
    expect(isReadAloudShortcut({ ...key, ctrlKey: true })).toBe(false);
    expect(isReadAloudShortcut({ ...key, altGraph: true })).toBe(false);
    expect(isReadAloudShortcut({ ...key, altKey: false })).toBe(false);
  });

  it("turns Read aloud on and off on any screen, and says so", async () => {
    const user = userEvent.setup();
    const stop = startReadAloudShortcut();
    await user.keyboard("{Alt>}r{/Alt}");
    expect(a11ySettingsStore.getState().readAloud).toBe(true);
    expect(announce).toHaveBeenLastCalledWith(t.turnedOn);
    await user.keyboard("{Alt>}r{/Alt}");
    expect(a11ySettingsStore.getState().readAloud).toBe(false);
    expect(announce).toHaveBeenLastCalledWith(t.turnedOff);
    // Read aloud no longer speaks the announcer, so the computer voice confirms it once.
    expect(spoken()).toEqual([t.turnedOff]);
    stop();
  });

  it("leaves the press to a student's own shortcut on the same keys", async () => {
    const user = userEvent.setup();
    const own = vi.fn((event: KeyboardEvent) => { if (event.code === "KeyR") { event.preventDefault(); event.stopPropagation(); } });
    window.addEventListener("keydown", own, true);
    const stop = startReadAloudShortcut();
    await user.keyboard("{Alt>}r{/Alt}");
    expect(a11ySettingsStore.getState().readAloud).toBe(false);
    stop();
    window.removeEventListener("keydown", own, true);
  });
});

describe("Alt+P", () => {
  it("is Alt+P by physical key only", () => {
    const key = { code: "KeyP", altKey: true, ctrlKey: false, shiftKey: false, metaKey: false };
    expect(isReadAloudPauseShortcut(key)).toBe(true);
    expect(isReadAloudPauseShortcut({ ...key, shiftKey: true })).toBe(false);
    expect(isReadAloudPauseShortcut({ ...key, ctrlKey: true })).toBe(false);
    expect(isReadAloudPauseShortcut({ ...key, altGraph: true })).toBe(false);
    expect(isReadAloudPauseShortcut({ ...key, altKey: false })).toBe(false);
  });

  it("pauses and resumes active speech without turning Read aloud off", async () => {
    const user = userEvent.setup();
    a11ySettingsStore.setState({ readAloud: true });
    synthState.speaking = true;
    const stop = startReadAloudShortcut();

    await user.keyboard("{Alt>}p{/Alt}");
    expect(synthState.pause).toHaveBeenCalledTimes(1);
    expect(a11ySettingsStore.getState().readAloud).toBe(true);

    await user.keyboard("{Alt>}p{/Alt}");
    expect(synthState.resume).toHaveBeenCalledTimes(1);
    expect(a11ySettingsStore.getState().readAloud).toBe(true);
    stop();
  });

  it("leaves the press to a student's own shortcut on Alt+P", async () => {
    const user = userEvent.setup();
    a11ySettingsStore.setState({ readAloud: true });
    synthState.speaking = true;
    const own = vi.fn((event: KeyboardEvent) => { if (event.code === "KeyP") { event.preventDefault(); event.stopPropagation(); } });
    window.addEventListener("keydown", own, true);
    const stop = startReadAloudShortcut();

    await user.keyboard("{Alt>}p{/Alt}");
    expect(synthState.pause).not.toHaveBeenCalled();
    stop();
    window.removeEventListener("keydown", own, true);
  });
});

function Hint({ watch }: { watch: ReturnType<typeof fakeReader>["watch"] }) { useReadAloudStartHint(3000, watch); return null; }

describe("start-up hint", () => {
  it("says once per launch how to turn on Read aloud when no screen reader runs", () => {
    vi.useFakeTimers();
    const { unmount } = render(<Hint watch={fakeReader(false).watch} />);
    act(() => { vi.advanceTimersByTime(3000); });
    expect(spoken()).toEqual([t.startHint]);
    unmount();
    render(<Hint watch={fakeReader(false).watch} />);
    act(() => { vi.advanceTimersByTime(3000); });
    expect(spoken()).toHaveLength(1);
  });

  it("stays quiet when a screen reader runs, even if it is found only after start-up", () => {
    vi.useFakeTimers();
    const reader = fakeReader(false);
    render(<Hint watch={reader.watch} />);
    act(() => { reader.set(true); vi.advanceTimersByTime(3000); });
    expect(speak).not.toHaveBeenCalled();
  });

  it("stays quiet when Read aloud is already on, or the screen is left first", () => {
    vi.useFakeTimers();
    a11ySettingsStore.setState({ readAloud: true });
    const first = render(<Hint watch={fakeReader(false).watch} />);
    act(() => { vi.advanceTimersByTime(3000); });
    first.unmount();
    a11ySettingsStore.setState({ readAloud: false });
    const second = render(<Hint watch={fakeReader(false).watch} />);
    second.unmount();
    act(() => { vi.advanceTimersByTime(3000); });
    expect(speak).not.toHaveBeenCalled();
  });
});

describe("two voices notice", () => {
  it("shows only while Read aloud is on and a screen reader runs", () => {
    const reader = fakeReader(false);
    render(<TwoVoicesNotice watch={reader.watch} />);
    act(() => a11ySettingsStore.setState({ readAloud: true }));
    expect(screen.queryByRole("alert")).toBeNull();
    act(() => reader.set(true));
    expect(screen.getByRole("alert")).toHaveTextContent(t.twoVoices.message);
  });

  it("turns Read aloud off without a second voice, and moves focus back to the screen", async () => {
    const user = userEvent.setup();
    a11ySettingsStore.setState({ readAloud: true });
    render(<><main><h1>Sign in</h1></main><TwoVoicesNotice watch={fakeReader(true).watch} /></>);
    await user.click(screen.getByRole("button", { name: t.twoVoices.turnOff }));
    expect(a11ySettingsStore.getState().readAloud).toBe(false);
    expect(announce).toHaveBeenLastCalledWith(t.turnedOff);
    expect(speak).not.toHaveBeenCalled();
    expect(screen.queryByRole("alert")).toBeNull();
    await vi.waitFor(() => expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Sign in" })));
  });

  it("can be kept on, and warns again only after either stops and starts again", async () => {
    const user = userEvent.setup();
    const reader = fakeReader(true);
    a11ySettingsStore.setState({ readAloud: true });
    render(<TwoVoicesNotice watch={reader.watch} />);
    await user.click(screen.getByRole("button", { name: t.twoVoices.keep }));
    expect(screen.queryByRole("alert")).toBeNull();
    expect(a11ySettingsStore.getState().readAloud).toBe(true);
    act(() => reader.set(false));
    act(() => reader.set(true));
    expect(screen.getByRole("alert")).toBeInTheDocument();
  });
});
