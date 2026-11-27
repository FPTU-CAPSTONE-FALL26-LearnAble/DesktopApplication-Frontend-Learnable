// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { FRAME } from "./app-window";
import { createWindow, getMainWindow, setRestrictionGuard } from "./window";

// Geometry follows the frame constants: margin g, title strip t, controls reach the page edge.
const g = FRAME.gap, t = FRAME.titleBar, controls = FRAME.titleBar - FRAME.edge;

const mock = vi.hoisted(() => {
  const events = () => {
    const listeners = new Map<string, ((...args: unknown[]) => void)[]>();
    const add = (name: string, listener: (...args: unknown[]) => void) => { listeners.set(name, [...(listeners.get(name) ?? []), listener]); };
    const emit = (name: string, ...args: unknown[]) => { for (const listener of listeners.get(name) ?? []) listener(...args); };
    return { listeners, add, emit };
  };
  const pageEvents = events();
  const page = {
    events: pageEvents,
    on: vi.fn(pageEvents.add), once: vi.fn(pageEvents.add),
    loadURL: vi.fn(async () => {}), loadFile: vi.fn(async () => {}),
    setWindowOpenHandler: vi.fn(), focus: vi.fn(), close: vi.fn(), isDestroyed: vi.fn(() => false),
  };
  const winEvents = events();
  const window = {
    events: winEvents,
    on: vi.fn(winEvents.add), show: vi.fn(), setTitle: vi.fn(), isDestroyed: vi.fn(() => false), setBackgroundColor: vi.fn(), setBackgroundMaterial: vi.fn(),
    setTitleBarOverlay: vi.fn(), fullScreen: false, isFullScreen() { return this.fullScreen; }, isKiosk: () => false,
    bounds: { x: 0, y: 0, width: 1280, height: 800 },
    getContentBounds() { return this.bounds; },
    contentView: { addChildView: vi.fn() },
  };
  const views: { kind: string; options?: unknown; setBounds: ReturnType<typeof vi.fn>; setBorderRadius: ReturnType<typeof vi.fn>; setBackgroundColor: ReturnType<typeof vi.fn> }[] = [];
  class View {
    kind = "view"; setBounds = vi.fn(); setBorderRadius = vi.fn(); setBackgroundColor = vi.fn(); setVisible = vi.fn();
    constructor() { views.push(this); }
  }
  class WebContentsView extends View {
    kind = "page"; webContents = page;
    constructor(public options: unknown) { super(); }
  }
  const shell = { openExternal: vi.fn() };
  const themeEvents = events();
  const nativeTheme = {
    events: themeEvents, shouldUseDarkColors: false, shouldUseHighContrastColors: false,
    on: vi.fn(themeEvents.add),
    removeListener: vi.fn((name: string, listener: (...args: unknown[]) => void) => {
      themeEvents.listeners.set(name, (themeEvents.listeners.get(name) ?? []).filter(l => l !== listener));
    }),
  };
  const systemColors: Record<string, string> = { window: "#1c1c1c", "window-text": "#ffff00" };
  const systemPreferences = { getColor: vi.fn((name: string) => systemColors[name]) };
  const support = { mica: true };
  const titleBar = { view: { kind: "title-bar", setBounds: vi.fn(), setVisible: vi.fn() }, update: vi.fn(), close: vi.fn(), focusPage: null as null | (() => void) };
  return { window, page, views, View, WebContentsView, shell, titleBar, nativeTheme, systemPreferences, support, BaseWindow: vi.fn(function () { return window; }) };
});
vi.mock("./title-bar", () => ({ createTitleBar: (_initial: unknown, focusPage: () => void) => { mock.titleBar.focusPage = focusPage; return mock.titleBar; } }));
vi.mock("electron", () => ({ BaseWindow: mock.BaseWindow, View: mock.View, WebContentsView: mock.WebContentsView, app: { isPackaged: false }, shell: mock.shell, nativeTheme: mock.nativeTheme, systemPreferences: mock.systemPreferences }));
// Mica support depends on the machine; the tests choose it.
vi.mock("./frame-theme", async original => ({ ...await original<typeof import("./frame-theme")>(), supportsMica: () => mock.support.mica }));
afterEach(() => {
  vi.unstubAllEnvs(); vi.clearAllMocks();
  mock.views.length = 0; mock.page.events.listeners.clear(); mock.window.events.listeners.clear();
  mock.window.bounds = { x: 0, y: 0, width: 1280, height: 800 };
  mock.window.fullScreen = false;
  mock.nativeTheme.events.listeners.clear();
  Object.assign(mock.nativeTheme, { shouldUseDarkColors: false, shouldUseHighContrastColors: false });
  mock.support.mica = true;
});
const view = (kind: string) => mock.views.find(v => v.kind === kind)!;

describe("sandbox-compatible desktop window", () => {
  it("loads the bundled CommonJS preload with isolation and sandbox enabled", () => {
    vi.stubEnv("ELECTRON_RENDERER_URL", "http://127.0.0.1:5173");
    createWindow(false);
    expect(mock.BaseWindow).toHaveBeenCalledWith(expect.objectContaining({ kiosk: false, show: false }));
    expect(mock.window.contentView.addChildView.mock.calls.map(([v]) => (v as { kind: string }).kind)).toEqual(["title-bar", "view", "page"]);
    expect(view("page").options).toEqual({
      webPreferences: expect.objectContaining({
        preload: expect.stringMatching(/[/\\]preload[/\\]index\.cjs$/),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
      }),
    });
    expect(mock.page.loadURL).toHaveBeenCalledWith("http://127.0.0.1:5173");
    expect(getMainWindow()?.webContents).toBe(mock.page);
  });

  it("opens https links externally only outside restrictions and never while restricted", () => {
    let restricted = false;
    const blocked: [string, string][] = [];
    setRestrictionGuard({ active: () => restricted, documentLost: () => {}, report: (kind, url) => { blocked.push([kind, url]); } });
    createWindow(false);
    const open = mock.page.setWindowOpenHandler.mock.calls[0][0] as (d: { url: string }) => { action: string };
    expect(open({ url: "https://example.com/help" })).toEqual({ action: "deny" });
    expect(mock.shell.openExternal).toHaveBeenCalledWith("https://example.com/help");
    mock.shell.openExternal.mockClear();
    restricted = true;
    expect(open({ url: "https://example.com/help" })).toEqual({ action: "deny" });
    expect(mock.shell.openExternal).not.toHaveBeenCalled();
    expect(blocked).toEqual([["popup", "https://example.com/help"]]);
  });
});

describe("window frame", () => {
  it("hides the native title bar and draws the window controls over a title strip in the frame colour", () => {
    createWindow(false);
    expect(mock.BaseWindow).toHaveBeenCalledWith(expect.objectContaining({
      title: "LearnAble",
      titleBarStyle: "hidden",
      backgroundMaterial: "mica",
      backgroundColor: "#00000000",
      titleBarOverlay: { color: "#00000000", symbolColor: "#1b1b1b", height: controls },
    }));
    expect(mock.titleBar.view.setVisible).toHaveBeenLastCalledWith(true);
    expect(mock.titleBar.view.setBounds).toHaveBeenLastCalledWith({ x: 0, y: 0, width: 1280, height: t });
  });

  it("insets the page below the title strip with rounded corners over a 1 px edge, and follows resizes", () => {
    createWindow(false);
    expect(view("page").setBorderRadius).toHaveBeenCalledWith(8);
    expect(view("view").setBorderRadius).toHaveBeenCalledWith(9);
    expect(view("page").setBounds).toHaveBeenLastCalledWith({ x: g, y: t, width: 1280 - 2 * g, height: 800 - t - g });
    expect(view("view").setBounds).toHaveBeenLastCalledWith({ x: g - 1, y: t - 1, width: 1280 - 2 * g + 2, height: 800 - t - g + 2 });
    mock.window.bounds = { x: 0, y: 0, width: 1920, height: 1080 };
    mock.window.events.emit("resize");
    expect(view("page").setBounds).toHaveBeenLastCalledWith({ x: g, y: t, width: 1920 - 2 * g, height: 1080 - t - g });
  });

  it("drops the title strip in full screen (the exam lockdown) and brings it back after", () => {
    createWindow(false);
    mock.window.bounds = { x: 0, y: 0, width: 1920, height: 1080 };
    mock.window.fullScreen = true;
    mock.window.events.emit("enter-full-screen");
    expect(mock.titleBar.view.setVisible).toHaveBeenLastCalledWith(false);
    expect(view("page").setBounds).toHaveBeenLastCalledWith({ x: g, y: g, width: 1920 - 2 * g, height: 1080 - 2 * g });
    mock.window.fullScreen = false;
    mock.window.events.emit("leave-full-screen");
    expect(mock.titleBar.view.setVisible).toHaveBeenLastCalledWith(true);
    expect(view("page").setBounds).toHaveBeenLastCalledWith({ x: g, y: t, width: 1920 - 2 * g, height: 1080 - t - g });
  });

  it("shows once the page has loaded and hands keyboard focus to the page whenever the window is focused", () => {
    createWindow(false);
    expect(mock.window.show).not.toHaveBeenCalled();
    mock.page.events.emit("did-finish-load");
    expect(mock.window.show).toHaveBeenCalledOnce();
    expect(mock.page.focus).toHaveBeenCalledOnce();
    mock.window.events.emit("focus");
    expect(mock.page.focus).toHaveBeenCalledTimes(2);
    mock.titleBar.focusPage!();
    expect(mock.page.focus).toHaveBeenCalledTimes(3);
  });

  it("names the window after the page's title, as a BrowserWindow would", () => {
    createWindow(false);
    mock.page.events.emit("page-title-updated", {}, "Sign in — LearnAble");
    expect(mock.window.setTitle).toHaveBeenLastCalledWith("Sign in — LearnAble");
    expect(mock.titleBar.update).toHaveBeenLastCalledWith({ title: "Sign in — LearnAble" });
  });

  it("follows the Windows theme live: Mica in light and dark, solid on older Windows, system colours under High Contrast", () => {
    createWindow(false);
    expect(view("view").setBackgroundColor).toHaveBeenLastCalledWith("#14000000");
    mock.nativeTheme.shouldUseDarkColors = true;
    mock.nativeTheme.events.emit("updated");
    expect(mock.window.setBackgroundMaterial).toHaveBeenLastCalledWith("mica");
    expect(mock.window.setTitleBarOverlay).toHaveBeenLastCalledWith({ color: "#00000000", symbolColor: "#ffffff", height: controls });
    expect(mock.titleBar.update).toHaveBeenLastCalledWith({ text: "#ffffff" });
    mock.support.mica = false;
    mock.nativeTheme.events.emit("updated");
    expect(mock.window.setBackgroundMaterial).toHaveBeenLastCalledWith("none");
    expect(mock.window.setBackgroundColor).toHaveBeenLastCalledWith("#202020");
    // The user's High Contrast colours come from a Windows-only API: run this part as Windows on any host.
    const platform = Object.getOwnPropertyDescriptor(process, "platform")!;
    Object.defineProperty(process, "platform", { ...platform, value: "win32" });
    try {
      mock.nativeTheme.shouldUseHighContrastColors = true;
      mock.nativeTheme.events.emit("updated");
    } finally {
      Object.defineProperty(process, "platform", platform);
    }
    expect(mock.window.setBackgroundColor).toHaveBeenLastCalledWith("#1c1c1c");
    expect(view("view").setBackgroundColor).toHaveBeenLastCalledWith("#ffff00");
    expect(mock.window.setTitleBarOverlay).toHaveBeenLastCalledWith({ color: "#1c1c1c", symbolColor: "#ffff00", height: controls });
  });

  it("closes the page and title strip with the window and stops following the theme", () => {
    createWindow(false);
    mock.window.events.emit("closed");
    expect(mock.page.close).toHaveBeenCalledOnce();
    expect(mock.titleBar.close).toHaveBeenCalledOnce();
    expect(getMainWindow()).toBeNull();
    expect(mock.nativeTheme.events.listeners.get("updated")).toEqual([]);
  });
});
