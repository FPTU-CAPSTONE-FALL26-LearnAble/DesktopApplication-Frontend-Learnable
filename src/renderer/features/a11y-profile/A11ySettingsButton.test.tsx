import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useKeymap } from "@/lib/keymap/useKeymap";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { accessibilityPanel as t } from "@/strings";
import { A11ySettingsButton } from "./A11ySettingsButton";
import { a11ySettingsStore } from "./store/a11ySettings";

const reset = () => a11ySettingsStore.getState().set({ textScale: 100, readAloud: false, dark: false, speechRate: 1, zoom: 100 });

describe("A11ySettingsButton shortcut", () => {
  afterEach(reset);

  it("opens with Ctrl+6, and shortcuts for the screen behind stay off while it is open", () => {
    reset();
    const behind = vi.fn();
    const Screen = () => { useKeymap(behind); return <A11ySettingsButton />; };
    render(<Screen />);
    expect(screen.getByRole("button", { name: t.open })).toHaveAttribute("aria-keyshortcuts", "Control+6");
    fireEvent.keyDown(window, { key: "6", ctrlKey: true });
    expect(screen.getByRole("dialog", { name: t.title })).toBeInTheDocument();
    behind.mockClear();
    fireEvent.keyDown(window, { key: "Enter", ctrlKey: true });
    expect(behind).not.toHaveBeenCalled();
  });
});

describe("A11ySettingsButton", () => {
  beforeEach(() => {
    reset();
    render(<A11ySettingsButton />);
    fireEvent.click(screen.getByRole("button", { name: t.open }));
  });
  afterEach(reset);

  it("groups display settings under a heading and offers each value as a radio", () => {
    expect(screen.getByRole("heading", { level: 3, name: t.display })).toBeInTheDocument();
    expect(screen.getByRole("group", { name: t.textSize })).toBeInTheDocument();
    fireEvent.click(within(screen.getByRole("group", { name: t.zoom })).getByRole("radio", { name: t.zoomLevel(150) }));
    expect(a11ySettingsStore.getState().zoom).toBe(150);
  });

  it("turns settings on and off with switches", () => {
    fireEvent.click(screen.getByRole("switch", { name: t.dark }));
    expect(a11ySettingsStore.getState().dark).toBe(true);
    expect(screen.getByRole("switch", { name: t.readAloud })).toHaveAccessibleDescription(t.readAloudHint);
  });

  it("offers reading speed only while Read aloud is on, named in full for screen readers", () => {
    expect(screen.queryByRole("group", { name: t.speechRate })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("switch", { name: t.readAloud }));
    fireEvent.click(screen.getByRole("radio", { name: t.speechRateValue(1.25) }));
    expect(a11ySettingsStore.getState().speechRate).toBe(1.25);
  });
});
