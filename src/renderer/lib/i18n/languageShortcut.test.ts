import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { onAnnounce } from "@/shared/a11y/announcer";
import { cues } from "@/lib/audio/cues";
import { language } from "@/strings";
import { chooseLocale, isLanguageShortcut, startLanguageShortcut, type LanguageKey } from "./languageShortcut";
import { LOCALE_STORAGE_KEY, localeStore } from "./localeStore";

const key = (over: Partial<LanguageKey> = {}): LanguageKey =>
  ({ code: "KeyL", altKey: true, ctrlKey: false, shiftKey: false, metaKey: false, ...over });

const press = (init: KeyboardEventInit = {}) => {
  const event = new KeyboardEvent("keydown", { code: "KeyL", key: "l", altKey: true, bubbles: true, cancelable: true, ...init });
  window.dispatchEvent(event);
  return event;
};

let said: string[] = [];
let stopListening = () => {};
beforeEach(() => {
  said = [];
  stopListening = onAnnounce((message) => said.push(message));
  vi.spyOn(cues, "play").mockImplementation(() => {});
});
afterEach(() => {
  stopListening();
  vi.restoreAllMocks();
  localeStore.setState({ locale: "en", locked: false });
  localStorage.clear();
});

describe("isLanguageShortcut", () => {
  it("is Alt+L by physical key", () => {
    expect(isLanguageShortcut(key())).toBe(true);
  });
  it.each([
    ["another key", { code: "KeyK" }],
    ["no Alt", { altKey: false }],
    ["Ctrl+Alt", { ctrlKey: true }],
    ["Alt+Shift, which switches the keyboard's input language", { shiftKey: true }],
    ["the Windows key", { metaKey: true }],
    ["AltGr, which types a character", { altGraph: true }],
  ])("is not %s", (_name, over) => {
    expect(isLanguageShortcut(key(over))).toBe(false);
  });
});

describe("localeStore", () => {
  it("starts in English and keeps the choice on this computer, under the web app's key", () => {
    expect(localeStore.getState().locale).toBe("en");
    expect(localeStore.getState().choose("vi")).toBe(true);
    expect(localeStore.getState().locale).toBe("vi");
    expect(JSON.parse(localStorage.getItem(LOCALE_STORAGE_KEY) ?? "{}")).toMatchObject({ state: { locale: "vi" } });
  });

  it("does not keep the lock: the app sets it again from the exam's state", () => {
    localeStore.getState().setLocked(true);
    expect(JSON.parse(localStorage.getItem(LOCALE_STORAGE_KEY) ?? "{}").state).not.toHaveProperty("locked");
  });

  it("refuses a change while the exam is under way", () => {
    localeStore.getState().setLocked(true);
    expect(localeStore.getState().choose("vi")).toBe(false);
    expect(localeStore.getState().locale).toBe("en");
  });

  it("reads a copy it cannot use as no choice", async () => {
    localStorage.setItem(LOCALE_STORAGE_KEY, JSON.stringify({ state: { locale: "fr" }, version: 0 }));
    await localeStore.persist.rehydrate();
    expect(localeStore.getState().locale).toBe("en");
    localStorage.setItem(LOCALE_STORAGE_KEY, JSON.stringify({ state: { locale: "vi" }, version: 0 }));
    await localeStore.persist.rehydrate();
    expect(localeStore.getState().locale).toBe("vi");
  });
});

describe("chooseLocale", () => {
  it("switches quietly: the new screen confirms it", () => {
    expect(chooseLocale("vi")).toBe(true);
    expect(localeStore.getState().locale).toBe("vi");
    expect(said).toEqual([]);
  });

  it("while locked, changes nothing and says why, with the warning sound", () => {
    localeStore.getState().setLocked(true);
    expect(chooseLocale("vi")).toBe(false);
    expect(localeStore.getState().locale).toBe("en");
    expect(said).toEqual([language.locked]);
    expect(cues.play).toHaveBeenCalledWith("warning");
  });
});

describe("startLanguageShortcut", () => {
  let stop = () => {};
  beforeEach(() => { stop = startLanguageShortcut(); });
  afterEach(() => stop());

  it("switches to the other language and back", () => {
    const event = press();
    expect(event.defaultPrevented).toBe(true);
    expect(localeStore.getState().locale).toBe("vi");
    press();
    expect(localeStore.getState().locale).toBe("en");
  });

  it("switches once for a held key", () => {
    press();
    press({ repeat: true });
    expect(localeStore.getState().locale).toBe("vi");
  });

  it("leaves the press to a student's own shortcut on the same keys", () => {
    const own = (event: KeyboardEvent) => event.preventDefault();
    window.addEventListener("keydown", own, { capture: true });
    press();
    window.removeEventListener("keydown", own, { capture: true });
    expect(localeStore.getState().locale).toBe("en");
  });

  it("while locked, says why and keeps the language", () => {
    localeStore.getState().setLocked(true);
    press();
    expect(localeStore.getState().locale).toBe("en");
    expect(said).toEqual([language.locked]);
  });

  it("stops listening", () => {
    stop();
    press();
    expect(localeStore.getState().locale).toBe("en");
  });
});
