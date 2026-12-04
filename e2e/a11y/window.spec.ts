/** Electron surfaces outside the React page: the title-bar view and the native window title. */
import { test, expect, views, windowTitle } from "../fixtures";
import { axTree, exposed, role, name } from "../lib/ax";

test.describe("title-bar view", () => {
  test("has no focusable element", async ({ electronApp, appPage }) => {
    void appPage;
    const strip = views(electronApp).find(p => p.url().startsWith("data:"));
    expect(strip, "title-bar WebContentsView").toBeTruthy();
    expect(await strip!.evaluate(() => document.querySelectorAll("a,button,input,select,textarea,[tabindex]").length)).toBe(0);
  });

  test("is hidden from assistive technology", async ({ electronApp, appPage }) => {
    // Known finding (audit plan §2.1): aria-hidden on <html> is ignored by Chromium, so the
    // #title::before text stays exposed. Fix: aria-hidden on <body> in src/main/desktop-shell/title-bar.ts.
    test.fail(true, "title-bar.ts puts aria-hidden on <html>, which Chromium ignores");
    void appPage;
    const strip = views(electronApp).find(p => p.url().startsWith("data:"))!;
    const text = exposed(await axTree(strip)).filter(n => role(n) === "StaticText").map(name);
    expect(text, "text exposed by the title strip").toEqual([]);
  });
});

test("window title names each screen", async ({ electronApp, goto }) => {
  const titles: Record<string, string> = {};
  for (const route of ["/", "/dang-nhap", "/desktop-demos/device-check"]) {
    await goto(route);
    titles[route] = await windowTitle(electronApp);
    expect.soft(titles[route], `window title on ${route}`).toMatch(/\S/);
  }
  expect(new Set(Object.values(titles)).size, `titles: ${JSON.stringify(titles)}`).toBe(3);
});
