// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";
const electron = vi.hoisted(() => {
  const events = new Map<string, (...args: unknown[]) => void>();
  const page = { on: vi.fn(), once: vi.fn(), isDestroyed: () => false, insertCSS: vi.fn(async () => "css"), removeInsertedCSS: vi.fn(async () => {}), loadURL: vi.fn(async () => {}), loadFile: vi.fn(async () => {}), setWindowOpenHandler: vi.fn() };
  const win = { on: vi.fn(), setTitle: vi.fn(), isFullScreen: () => false, isKiosk: () => false, setTitleBarOverlay: vi.fn(), restore: vi.fn(), focus: vi.fn(), isMinimized: () => true, getContentBounds: () => ({ x: 0, y: 0, width: 1280, height: 800 }), contentView: { addChildView: vi.fn() } };
  class View { setBackgroundColor = vi.fn(); setBorderRadius = vi.fn(); setBounds = vi.fn(); setVisible = vi.fn(); }
  class WebContentsView extends View { webContents = page; }
  return { events, win, page, View, WebContentsView, lock: vi.fn(() => true), quit: vi.fn(), constructor: vi.fn(function () { return win; }) };
});
vi.mock("electron", () => ({
  BaseWindow: Object.assign(electron.constructor, { getAllWindows: () => [electron.win] }), View: electron.View, WebContentsView: electron.WebContentsView,
  app: { requestSingleInstanceLock: electron.lock, quit: electron.quit, whenReady: async () => {}, on: (name: string, fn: (...args: unknown[]) => void) => electron.events.set(name, fn), isPackaged: false },
  Menu: { setApplicationMenu: vi.fn() }, ipcMain: { on: vi.fn() }, nativeTheme: { on: vi.fn(), removeListener: vi.fn(), shouldUseDarkColors: false, shouldUseHighContrastColors: false }, systemPreferences: { getColor: vi.fn() }, shell: { openExternal: vi.fn() },
  session: { defaultSession: { setPermissionRequestHandler: vi.fn(), setPermissionCheckHandler: vi.fn() } },
}));
beforeEach(() => { vi.resetModules(); vi.clearAllMocks(); electron.events.clear(); electron.lock.mockReturnValue(true); });
it("a second process without the lock quits before initializing services or a window", async () => {
  electron.lock.mockReturnValue(false);
  const initialize = vi.fn();
  (await import("./lifecycle")).startDesktopShell(initialize);
  await Promise.resolve();
  expect(electron.quit).toHaveBeenCalledOnce();
  expect(initialize).not.toHaveBeenCalled(); expect(electron.constructor).not.toHaveBeenCalled();
});
it("second-launch arguments only restore/focus the existing window, never initialize services or navigate again", async () => {
  const initialize = vi.fn();
  (await import("./lifecycle")).startDesktopShell(initialize);
  await Promise.resolve();
  expect(initialize).toHaveBeenCalledOnce(); expect(electron.constructor).toHaveBeenCalledOnce();
  const loaded = electron.page.loadFile.mock.calls.length + electron.page.loadURL.mock.calls.length;
  electron.events.get("second-instance")!({}, ["--policy=attacker", "--start-exam", "--reset-demo"], "untrusted");
  expect(initialize).toHaveBeenCalledOnce(); expect(electron.constructor).toHaveBeenCalledOnce();
  expect(electron.page.loadFile.mock.calls.length + electron.page.loadURL.mock.calls.length).toBe(loaded);
  expect(electron.win.restore).toHaveBeenCalledOnce(); expect(electron.win.focus).toHaveBeenCalledOnce();
});
