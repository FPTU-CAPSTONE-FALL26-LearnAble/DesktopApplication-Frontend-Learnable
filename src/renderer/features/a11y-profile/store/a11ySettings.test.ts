import { afterEach, describe, expect, it, vi } from "vitest";
import { a11ySettingsStore, applyA11ySettings } from "./a11ySettings";
import { startReadAloud } from "../services/readAloud";

afterEach(() => {
  a11ySettingsStore.getState().set({ textScale: 100, readAloud: false, theme: "default", speechRate: 1, zoom: 100 });
  document.body.innerHTML = "";
  localStorage.clear();
});

describe("persisted Read aloud consent", () => {
  it("resets legacy speech opt-in once while preserving preferences and later opt-in", async () => {
    localStorage.setItem("learnable.a11y", JSON.stringify({ state: { textScale: 150, dark: true, readAloud: true }, version: 0 }));
    await a11ySettingsStore.persist.rehydrate();
    expect(a11ySettingsStore.getState()).toMatchObject({ textScale: 150, theme: "dark", readAloud: false });
    a11ySettingsStore.getState().set({ readAloud: true });
    await a11ySettingsStore.persist.rehydrate();
    expect(a11ySettingsStore.getState().readAloud).toBe(true);
  });
});

describe("settings saved before speech rate and zoom existed", () => {
  it("keep the student's choices, including an explicit Read aloud opt-in, and start speech rate and zoom at their defaults", async () => {
    localStorage.setItem("learnable.a11y", JSON.stringify({ state: { textScale: 125, dark: true, readAloud: true }, version: 1 }));
    await a11ySettingsStore.persist.rehydrate();
    expect(a11ySettingsStore.getState()).toMatchObject({ textScale: 125, theme: "dark", readAloud: true, speechRate: 1, zoom: 100 });
  });
});

describe("settings saved before the colour theme existed (version 2)", () => {
  it("turn the Dark switch into the dark theme and drop it", async () => {
    localStorage.setItem("learnable.a11y", JSON.stringify({ state: { textScale: 100, dark: true, readAloud: false, speechRate: 1, zoom: 100 }, version: 2 }));
    await a11ySettingsStore.persist.rehydrate();
    expect(a11ySettingsStore.getState().theme).toBe("dark");
    expect(a11ySettingsStore.getState()).not.toHaveProperty("dark");
  });

  it("keep the exam player's last contrast choice as the theme, moved to the closest remaining one", async () => {
    localStorage.setItem("learnable.examPlayerView", JSON.stringify({ contrast: "yellowOnBlack", textScale: 125 }));
    localStorage.setItem("learnable.a11y", JSON.stringify({ state: { dark: false }, version: 2 }));
    await a11ySettingsStore.persist.rehydrate();
    expect(a11ySettingsStore.getState().theme).toBe("yellow");

    localStorage.setItem("learnable.examPlayerView", JSON.stringify({ contrast: "inverted", textScale: 100 }));
    localStorage.setItem("learnable.a11y", JSON.stringify({ state: { dark: false }, version: 2 }));
    await a11ySettingsStore.persist.rehydrate();
    expect(a11ySettingsStore.getState().theme).toBe("dark");
  });

  it("start on the default theme when nothing was chosen", async () => {
    localStorage.setItem("learnable.a11y", JSON.stringify({ state: { dark: false }, version: 2 }));
    await a11ySettingsStore.persist.rehydrate();
    expect(a11ySettingsStore.getState().theme).toBe("default");
  });
});

describe("applyA11ySettings", () => {
  it("scales only the type scale and applies the colour theme", () => {
    const root = document.documentElement;
    const stop = applyA11ySettings();
    a11ySettingsStore.getState().set({ textScale: 150, theme: "dark" });
    expect(root.style.getPropertyValue("--text-scale")).toBe("1.5");
    expect(root.style.fontSize).toBe("");
    expect(root.classList.contains("dark")).toBe(true);
    // Dark sets data-contrast too, which turns the code editor's colours monochrome.
    expect(root.dataset.contrast).toBe("dark");

    a11ySettingsStore.getState().set({ theme: "white" });
    expect(root.dataset.contrast).toBe("white");
    expect(root.classList.contains("dark")).toBe(false);

    a11ySettingsStore.getState().set({ textScale: 100, theme: "default" });
    expect(root.style.getPropertyValue("--text-scale")).toBe("");
    expect(root.classList.contains("dark")).toBe(false);
    expect(root.dataset.contrast).toBeUndefined();
    stop();
  });
});

describe("startReadAloud", () => {
  it("reads already focused entry context when restored opt-in starts after screen effects", () => {
    const speak = vi.fn();
    vi.stubGlobal("speechSynthesis", { speak, cancel: vi.fn() });
    vi.stubGlobal("SpeechSynthesisUtterance", class { lang = ""; constructor(public text: string) {} });
    document.body.innerHTML = '<h1 tabindex="-1">Sign in</h1>';
    document.querySelector("h1")!.focus();
    a11ySettingsStore.getState().set({ readAloud: true });
    const stop = startReadAloud();
    expect(speak).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ text: "Sign in. Heading level 1" }));
    stop();
    vi.unstubAllGlobals();
  });

  it("reads a newly rendered urgent error without requiring an existing live region", async () => {
    const speak = vi.fn();
    vi.stubGlobal("speechSynthesis", { speak, cancel: vi.fn() });
    vi.stubGlobal("SpeechSynthesisUtterance", class { lang = ""; constructor(public text: string) {} });
    a11ySettingsStore.getState().set({ readAloud: true });
    const stop = startReadAloud();
    document.body.innerHTML = '<p role="alert">Unable to save answers. Retry saving.</p>';
    await Promise.resolve();
    expect(speak).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ text: "Unable to save answers. Retry saving.", lang: "en" }));
    stop();
    vi.unstubAllGlobals();
  });

  it("reads focused context only after opt-in, respecting the content language", () => {
    const speak = vi.fn();
    vi.stubGlobal("speechSynthesis", { speak, cancel: vi.fn() });
    vi.stubGlobal("SpeechSynthesisUtterance", class { lang = ""; constructor(public text: string) {} });
    document.body.innerHTML = '<h2 tabindex="-1" lang="vi" aria-describedby="position">Câu hỏi gốc</h2><span id="position">Question 1 of 2</span><button>Next</button>';
    const stop = startReadAloud();
    document.querySelector("button")!.focus();
    expect(speak).not.toHaveBeenCalled();
    a11ySettingsStore.getState().set({ readAloud: true });
    document.querySelector("h2")!.focus();
    expect(speak).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ text: "Câu hỏi gốc. Heading level 2. Question 1 of 2", lang: "vi" }));
    stop();
    vi.unstubAllGlobals();
  });

  it("speaks the latest live message once per mutation batch and discards queued speech", async () => {
    const speak = vi.fn();
    const cancel = vi.fn();
    vi.stubGlobal("speechSynthesis", { speak, cancel });
    vi.stubGlobal("SpeechSynthesisUtterance", class { lang = ""; constructor(public text: string) {} });
    const region = document.createElement("div");
    region.setAttribute("aria-live", "polite");
    document.body.append(region);
    a11ySettingsStore.getState().set({ readAloud: true });
    const stop = startReadAloud();
    region.textContent = "Checking camera";
    region.textContent = "Camera ready";
    await Promise.resolve();
    expect(speak).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ text: "Camera ready" }));
    region.textContent = "Continue to audio";
    await Promise.resolve();
    expect(cancel).toHaveBeenCalledTimes(2);
    stop();
    vi.unstubAllGlobals();
  });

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
