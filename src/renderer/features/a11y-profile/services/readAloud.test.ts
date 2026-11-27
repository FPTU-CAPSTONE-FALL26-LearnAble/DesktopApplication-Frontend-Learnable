import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { a11ySettingsStore } from "../store/a11ySettings";
import { startReadAloud } from "./readAloud";

const speak = vi.fn();
let stop: () => void;

beforeEach(() => {
  vi.stubGlobal("speechSynthesis", { speak, cancel: vi.fn() });
  vi.stubGlobal("SpeechSynthesisUtterance", class { constructor(public text: string) {} });
  a11ySettingsStore.setState({ readAloud: true });
  stop = startReadAloud();
});
afterEach(() => {
  stop();
  document.body.innerHTML = "";
  speak.mockReset();
  a11ySettingsStore.setState({ readAloud: false });
  vi.unstubAllGlobals();
});

it("stays silent about focus inside content hidden from assistive technology, as a screen reader does", () => {
  document.body.innerHTML = `<aside aria-hidden="true"><button type="button" tabindex="-1">Emergency exit demo</button></aside>
    <button type="button">Sign in</button>`;
  const [hidden, shown] = document.querySelectorAll("button");
  hidden.focus();
  expect(speak).not.toHaveBeenCalled();
  shown.focus();
  expect(speak).toHaveBeenCalledTimes(1);
  expect(speak.mock.lastCall?.[0].text).toBe("Sign in. Button");
});
