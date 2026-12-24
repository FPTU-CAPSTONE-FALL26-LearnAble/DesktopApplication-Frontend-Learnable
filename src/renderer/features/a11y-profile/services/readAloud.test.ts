import { createElement } from "react";
import { render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ANNOUNCE_GAP_MS, announce } from "@/shared/a11y/announcer";
import { LiveRegion } from "@/shared/a11y/LiveRegion";
import { a11ySettingsStore } from "../store/a11ySettings";
import { startReadAloud } from "./readAloud";

let said: string[];
let stop: () => void;

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
  said = [];
  vi.stubGlobal("speechSynthesis", {
    speak: (spoken: { text: string }) => said.push(spoken.text),
    cancel: vi.fn(),
    resume: vi.fn(),
    paused: false,
  });
  vi.stubGlobal("SpeechSynthesisUtterance", class { lang = ""; rate = 1; constructor(public text: string) {} });
  a11ySettingsStore.getState().set({ readAloud: true });
  stop = startReadAloud();
});

afterEach(() => {
  stop();
  a11ySettingsStore.getState().set({ readAloud: false });
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

const type = (field: HTMLInputElement | HTMLTextAreaElement, data: string) => {
  field.value += data;
  field.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data }));
};

describe("Read aloud", () => {
  it("reads on after a main heading that has no description of its own", () => {
    document.body.innerHTML = `<main><h1 id="h" tabindex="-1">Exam submitted</h1><p>Stay at your seat.</p><button>Close</button></main>`;
    document.getElementById("h")!.focus();
    expect(said).toEqual(["Exam submitted. Heading level 1. Stay at your seat."]);
  });

  it("does not read on after a heading that already has a description", () => {
    document.body.innerHTML = `<main><span id="d">Enter your code.</span>
      <h1 id="h" tabindex="-1" aria-describedby="d">Sign in</h1><p>Enter your code.</p></main>`;
    document.getElementById("h")!.focus();
    expect(said).toEqual(["Sign in. Heading level 1. Enter your code."]);
  });

  it("says only the new value while a slider moves", async () => {
    document.body.innerHTML = `<span id="s" role="slider" tabindex="0" aria-label="Reading speed" aria-valuenow="1"
      aria-valuetext="Normal speed"></span>`;
    const slider = document.getElementById("s")!;
    slider.focus();
    said = [];
    slider.setAttribute("aria-valuenow", "1.25");
    slider.setAttribute("aria-valuetext", "A little faster");
    await settle();
    expect(said).toEqual(["A little faster"]);
  });

  it("says a switch's new state when it is toggled", async () => {
    document.body.innerHTML = `<button id="w" role="switch" aria-checked="false">Action sounds</button>`;
    const control = document.getElementById("w")!;
    control.focus();
    said = [];
    control.setAttribute("aria-checked", "true");
    await settle();
    await settle();
    expect(said).toEqual(["Action sounds. Switch. On"]);
  });

  it("echoes each character in a field, each word in a text box, and nothing in a password field", () => {
    document.body.innerHTML = `<input id="c" /><input id="p" type="password" /><textarea id="a"></textarea>`;
    const code = document.getElementById("c") as HTMLInputElement;
    const password = document.getElementById("p") as HTMLInputElement;
    const answer = document.getElementById("a") as HTMLTextAreaElement;
    type(code, "S");
    type(code, " ");
    type(password, "x");
    type(answer, "Hello");
    type(answer, " ");
    expect(said).toEqual(["S", "Space", "Hello"]);
  });

  it("skips focus fallback on body and documentElement instead of reading the whole page", async () => {
    document.body.innerHTML = `<main><h1>Sign in</h1><button id="s">Sign in</button></main>`;
    document.body.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
    document.documentElement.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
    await settle();
    expect(said).toEqual([]);
  });

  it("skips live regions marked data-no-read-aloud so screen-reader-only alerts are not duplicated", async () => {
    const alert = document.createElement("p");
    alert.setAttribute("role", "alert");
    alert.setAttribute("data-no-read-aloud", "");
    alert.textContent = "A screen reader is running and Read aloud is on.";
    document.body.appendChild(alert);
    await settle();
    expect(said).toEqual([]);
  });

  it.each([false, true])("says an announcement once, and once more when it is repeated (assertive: %s)", async (assertive) => {
    const written = () => new Promise((resolve) => setTimeout(resolve, ANNOUNCE_GAP_MS + 50));
    const view = render(createElement(LiveRegion));
    announce("Answer saved", { assertive });
    await written();
    expect(said).toEqual(["Answer saved"]);
    announce("Answer saved", { assertive });
    await written();
    expect(said).toEqual(["Answer saved", "Answer saved"]);
    view.unmount();
  });
});
