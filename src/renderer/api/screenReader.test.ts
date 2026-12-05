import { describe, expect, it, vi } from "vitest";
import type { ScreenReaderApi } from "@shared/contracts/screen-reader";
import { watchScreenReader } from "./screenReader";

function fakeApi(answer: Promise<boolean>) {
  let deliver: (active: boolean) => void = () => {};
  const off = vi.fn();
  const api: ScreenReaderApi = { active: () => answer, onChange: (listener) => { deliver = listener; return off; } };
  return { api, change: (active: boolean) => deliver(active), off };
}

describe("watchScreenReader", () => {
  it("reports main's answer, then each change", async () => {
    const t = fakeApi(Promise.resolve(true));
    const heard: boolean[] = [];
    watchScreenReader((active) => heard.push(active), t.api);
    await Promise.resolve(); await Promise.resolve();
    t.change(false);
    expect(heard).toEqual([true, false]);
  });

  it("keeps a change that arrives before the first answer", async () => {
    let answer!: (active: boolean) => void;
    const t = fakeApi(new Promise((resolve) => { answer = resolve; }));
    const heard: boolean[] = [];
    watchScreenReader((active) => heard.push(active), t.api);
    t.change(true);
    answer(false);
    await Promise.resolve(); await Promise.resolve();
    expect(heard).toEqual([true]);
  });

  it("reports nothing outside the desktop app or after stopping", async () => {
    const heard: boolean[] = [];
    watchScreenReader((active) => heard.push(active), undefined)();
    const t = fakeApi(Promise.resolve(true));
    watchScreenReader((active) => heard.push(active), t.api)();
    await Promise.resolve(); await Promise.resolve();
    expect(heard).toEqual([]);
    expect(t.off).toHaveBeenCalledOnce();
  });
});
