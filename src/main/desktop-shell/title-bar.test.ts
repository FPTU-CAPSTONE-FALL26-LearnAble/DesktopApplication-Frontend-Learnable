// @vitest-environment node
import { afterEach, expect, it, vi } from "vitest";
import { TITLE_BAR_URL, createTitleBar, cssString, titleBarCss } from "./title-bar";

const mock = vi.hoisted(() => {
  const listeners = new Map<string, (...args: unknown[]) => void>();
  let sheet = 0;
  const contents = {
    listeners,
    on: vi.fn((name: string, listener: (...args: unknown[]) => void) => listeners.set(name, listener)),
    once: vi.fn((name: string, listener: (...args: unknown[]) => void) => listeners.set(name, listener)),
    loadURL: vi.fn(async () => {}), setWindowOpenHandler: vi.fn(), close: vi.fn(), isDestroyed: vi.fn(() => false),
    insertCSS: vi.fn(async () => `sheet-${++sheet}`), removeInsertedCSS: vi.fn(async () => {}),
  };
  class WebContentsView { webContents = contents; setBackgroundColor = vi.fn(); constructor(public options: { webPreferences: Record<string, unknown> }) { views.push(this); } }
  const views: WebContentsView[] = [];
  return { contents, views, WebContentsView };
});
vi.mock("electron", () => ({ WebContentsView: mock.WebContentsView }));
afterEach(() => { vi.clearAllMocks(); mock.views.length = 0; mock.contents.listeners.clear(); });
const flush = () => new Promise(resolve => setTimeout(resolve, 0));
const light = "#0f172b";

it("is static markup that runs no script, fetches nothing and stays out of the accessibility tree", () => {
  const html = decodeURIComponent(TITLE_BAR_URL.slice(TITLE_BAR_URL.indexOf(",") + 1));
  expect(html).toContain(`content="default-src 'none'; style-src 'unsafe-inline'"`);
  expect(html).toContain('aria-hidden="true"');
  expect(html).toContain("-webkit-app-region:drag");
  expect(html).not.toMatch(/<script/i);
  createTitleBar({ text: light, title: "LearnAble" }, () => {});
  expect(mock.views[0].options.webPreferences).toMatchObject({ javascript: false, sandbox: true, contextIsolation: true, nodeIntegration: false, devTools: false });
  expect(mock.views[0].options.webPreferences).not.toHaveProperty("preload");
  // The window's frame colour shows through the strip.
  expect((mock.views[0] as unknown as { setBackgroundColor: ReturnType<typeof vi.fn> }).setBackgroundColor).toHaveBeenCalledWith("#00000000");
});

it("cannot navigate or open windows, and hands keyboard focus back to the page", () => {
  const focusPage = vi.fn();
  createTitleBar({ text: light, title: "LearnAble" }, focusPage);
  const event = { preventDefault: vi.fn() };
  mock.contents.listeners.get("will-navigate")!(event, "https://example.com/");
  expect(event.preventDefault).toHaveBeenCalled();
  const open = mock.contents.setWindowOpenHandler.mock.calls[0][0] as () => { action: string };
  expect(open()).toEqual({ action: "deny" });
  mock.contents.listeners.get("focus")!();
  expect(focusPage).toHaveBeenCalledOnce();
});

it("applies colours and title as one injected stylesheet, replacing the previous one", async () => {
  const bar = createTitleBar({ text: light, title: "LearnAble" }, () => {});
  bar.update({ title: "Too early" });
  await flush();
  expect(mock.contents.insertCSS).not.toHaveBeenCalled();
  mock.contents.listeners.get("did-finish-load")!();
  await flush();
  expect(mock.contents.insertCSS).toHaveBeenLastCalledWith(titleBarCss(light, "Too early"));
  bar.update({ text: "#ffdf20" });
  bar.update({ title: "Sign in — LearnAble" });
  await flush();
  expect(mock.contents.insertCSS).toHaveBeenLastCalledWith(titleBarCss("#ffdf20", "Sign in — LearnAble"));
  expect(mock.contents.removeInsertedCSS.mock.calls).toEqual([["sheet-1"], ["sheet-2"]]);
  bar.close();
  expect(mock.contents.close).toHaveBeenCalledOnce();
});

it("escapes page titles into a safe CSS string", () => {
  expect(cssString('Quiz "A" \\ part\n2')).toBe('"Quiz \\"A\\" \\\\ part 2"');
  expect(titleBarCss(light, "x\"}body{display:none")).toContain('content:"x\\"}body{display:none"');
});
