// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";
const electron = vi.hoisted(() => {
  const events = new Map<string, (...args: unknown[]) => void>();
  const win = { on: vi.fn(), loadURL: vi.fn(), loadFile: vi.fn(), restore: vi.fn(), focus: vi.fn(), isMinimized: () => true, webContents: { on: vi.fn(), setWindowOpenHandler: vi.fn() } };
  return { events, win, lock: vi.fn(() => true), quit: vi.fn(), constructor: vi.fn(function () { return win; }) };
});
vi.mock("electron", () => ({
  BrowserWindow: Object.assign(electron.constructor, { getAllWindows: () => [electron.win] }),
  app: { requestSingleInstanceLock: electron.lock, quit: electron.quit, whenReady: async () => {}, on: (name: string, fn: (...args: unknown[]) => void) => electron.events.set(name, fn), isPackaged: false },
  Menu: { setApplicationMenu: vi.fn() }, ipcMain: { on: vi.fn() }, shell: { openExternal: vi.fn() },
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
  const loaded = electron.win.loadFile.mock.calls.length + electron.win.loadURL.mock.calls.length;
  electron.events.get("second-instance")!({}, ["--policy=attacker", "--start-exam", "--reset-demo"], "untrusted");
  expect(initialize).toHaveBeenCalledOnce(); expect(electron.constructor).toHaveBeenCalledOnce();
  expect(electron.win.loadFile.mock.calls.length + electron.win.loadURL.mock.calls.length).toBe(loaded);
  expect(electron.win.restore).toHaveBeenCalledOnce(); expect(electron.win.focus).toHaveBeenCalledOnce();
});
