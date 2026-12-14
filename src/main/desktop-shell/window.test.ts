// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { createWindow, setRestrictionGuard } from "./window";

const mock = vi.hoisted(() => {
  const window = {
    on: vi.fn(),
    loadURL: vi.fn(),
    loadFile: vi.fn(),
    webContents: { on: vi.fn(), setWindowOpenHandler: vi.fn() },
  };
  const shell = { openExternal: vi.fn() };
  return { window, shell, BrowserWindow: vi.fn(function () { return window; }) };
});
vi.mock("electron", () => ({ BrowserWindow: mock.BrowserWindow, app: { isPackaged: false }, shell: mock.shell }));
afterEach(() => { vi.unstubAllEnvs(); vi.clearAllMocks(); });

describe("sandbox-compatible desktop window", () => {
  it("loads the bundled CommonJS preload with isolation and sandbox enabled", () => {
    vi.stubEnv("ELECTRON_RENDERER_URL", "http://127.0.0.1:5173");
    createWindow(false);
    expect(mock.BrowserWindow).toHaveBeenCalledWith(expect.objectContaining({
      kiosk: false,
      webPreferences: expect.objectContaining({
        preload: expect.stringMatching(/[/\\]preload[/\\]index\.cjs$/),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
      }),
    }));
    expect(mock.window.loadURL).toHaveBeenCalledWith("http://127.0.0.1:5173");
  });

  it("opens https links externally only outside restrictions and never while restricted", () => {
    let restricted = false;
    const blocked: [string, string][] = [];
    setRestrictionGuard({ active: () => restricted, documentLost: () => {}, report: (kind, url) => { blocked.push([kind, url]); } });
    createWindow(false);
    const open = mock.window.webContents.setWindowOpenHandler.mock.calls[0][0] as (d: { url: string }) => { action: string };
    expect(open({ url: "https://example.com/help" })).toEqual({ action: "deny" });
    expect(mock.shell.openExternal).toHaveBeenCalledWith("https://example.com/help");
    mock.shell.openExternal.mockClear();
    restricted = true;
    expect(open({ url: "https://example.com/help" })).toEqual({ action: "deny" });
    expect(mock.shell.openExternal).not.toHaveBeenCalled();
    expect(blocked).toEqual([["popup", "https://example.com/help"]]);
  });
});
