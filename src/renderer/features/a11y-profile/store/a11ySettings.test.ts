import { afterEach, describe, expect, it, vi } from "vitest";
import { a11ySettingsStore, applyA11ySettings } from "./a11ySettings";
import { startReadAloud } from "../services/readAloud";

afterEach(() => {
  a11ySettingsStore.getState().set({ textScale: 100, readAloud: false, dark: false });
  document.body.innerHTML = "";
});

describe("applyA11ySettings", () => {
  it("scales only the type scale and toggles the dark theme", () => {
    const root = document.documentElement;
    const stop = applyA11ySettings();
    a11ySettingsStore.getState().set({ textScale: 150, dark: true });
    expect(root.style.getPropertyValue("--text-scale")).toBe("1.5");
    expect(root.style.fontSize).toBe("");
    expect(root.classList.contains("dark")).toBe(true);

    a11ySettingsStore.getState().set({ textScale: 100, dark: false });
    expect(root.style.getPropertyValue("--text-scale")).toBe("");
    expect(root.classList.contains("dark")).toBe(false);
    stop();
  });
});

describe("startReadAloud", () => {
  it("speaks live-region messages only while Read aloud is on", async () => {
    const speak = vi.fn();
    vi.stubGlobal("speechSynthesis", { speak, cancel: vi.fn() });
    vi.stubGlobal(
      "SpeechSynthesisUtterance",
      class {
        lang = "";
        constructor(public text: string) {}
      },
    );
    const region = document.createElement("div");
    region.setAttribute("aria-live", "polite");
    document.body.append(region);
    const stop = startReadAloud();

    region.textContent = "Not spoken.";
    await Promise.resolve();
    expect(speak).not.toHaveBeenCalled();

    a11ySettingsStore.getState().set({ readAloud: true });
    region.textContent = "You are checked in.";
    await Promise.resolve();
    expect(speak).toHaveBeenCalledWith(expect.objectContaining({ text: "You are checked in." }));

    stop();
    vi.unstubAllGlobals();
  });
});
