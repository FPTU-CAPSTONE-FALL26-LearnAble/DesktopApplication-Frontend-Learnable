// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { createWindow } from "./window";

const mock = vi.hoisted(() => {
  const window = {
    on: vi.fn(),
    loadURL: vi.fn(),
    loadFile: vi.fn(),
    webContents: { on: vi.fn(), setWindowOpenHandler: vi.fn() },
  };
  return { window, BrowserWindow: vi.fn(function () { return window; }) };
});
vi.mock("electron", () => ({ BrowserWindow: mock.BrowserWindow, app: { isPackaged: false }, shell: { openExternal: vi.fn() } }));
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
});
