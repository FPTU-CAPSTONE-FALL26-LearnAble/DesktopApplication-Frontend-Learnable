import { EventEmitter } from "node:events";
import { describe, expect, it, vi } from "vitest";

const display = { x: 0, y: 0, width: 1920, height: 1080 };
vi.mock("electron", () => ({
  Menu: { getApplicationMenu: () => null },
  screen: { getDisplayMatching: () => ({ bounds: display }) },
}));
const { acquireWindowControls } = await import("./window-controls");

/** A window that, like Windows, ignores full screen while it cannot be resized or has a minimum size. */
function fakeWindow() {
  const events = new EventEmitter();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- a loose stand-in for BrowserWindow
  const w: any = {
    bounds: { x: 100, y: 100, width: 1280, height: 800 }, fullscreen: false, resizable: true, maximizable: true,
    minimizable: true, closable: true, onTop: false, min: [1024, 700] as [number, number],
    on: (n: string, f: (...a: unknown[]) => void) => { events.on(n, f); return w; },
    once: (n: string, f: (...a: unknown[]) => void) => { events.once(n, f); return w; },
    removeListener: (n: string, f: (...a: unknown[]) => void) => { events.removeListener(n, f); return w; },
    isDestroyed: () => false, destroy: vi.fn(), restore: vi.fn(), show: vi.fn(), focused: true, focus: vi.fn(), moveTop: vi.fn(), isFocused: () => w.focused, webContents: { focus: vi.fn(), isFocused: () => w.focused },
    isResizable: () => w.resizable, setResizable: (v: boolean) => { w.resizable = v; },
    isMinimizable: () => w.minimizable, setMinimizable: (v: boolean) => { w.minimizable = v; },
    isMaximizable: () => w.maximizable, setMaximizable: (v: boolean) => { w.maximizable = v; },
    isClosable: () => w.closable, setClosable: (v: boolean) => { w.closable = v; },
    isAlwaysOnTop: () => w.onTop, setAlwaysOnTop: (v: boolean) => { w.onTop = v; },
    isMenuBarVisible: () => false, setMenu: vi.fn(), setMenuBarVisibility: vi.fn(),
    getMinimumSize: () => w.min, setMinimumSize: (a: number, b: number) => { w.min = [a, b]; },
    getBounds: () => ({ ...w.bounds }), setBounds: (b: typeof w.bounds) => { w.bounds = { ...b }; },
    isFullScreen: () => w.fullscreen,
    setFullScreen: (v: boolean) => {
      w.fullscreen = v;
      if (v && w.resizable && w.min[0] === 0) w.bounds = { ...display };
      events.emit(v ? "enter-full-screen" : "leave-full-screen");
    },
  };
  return w;
}

describe("acquireWindowControls", () => {
  it("fills the whole display, then locks the size, and gives the old window back on release", async () => {
    const w = fakeWindow();
    const release = await acquireWindowControls(w as never, () => {}, () => {});
    expect(w.bounds).toEqual(display);
    expect(w.resizable).toBe(false);
    expect(w.maximizable).toBe(false);
    release();
    expect(w.fullscreen).toBe(false);
    expect(w.bounds).toEqual({ x: 100, y: 100, width: 1280, height: 800 });
    expect(w.min).toEqual([1024, 700]);
    expect(w.resizable).toBe(true);
  });

  it("focuses the window and its page once full screen, so the keyboard works", async () => {
    const w = fakeWindow();
    await acquireWindowControls(w as never, () => {}, () => {});
    expect(w.focus).toHaveBeenCalled();
    expect(w.webContents.focus).toHaveBeenCalled();
  });

  it("keeps taking focus back while the shell holds it, then stops, and stops on release", async () => {
    vi.useFakeTimers();
    try {
      const w = fakeWindow();
      w.focused = false; // Explorer has focus
      const release = await acquireWindowControls(w as never, () => {}, () => {});
      const first = w.focus.mock.calls.length;
      await vi.advanceTimersByTimeAsync(450);
      expect(w.focus.mock.calls.length).toBeGreaterThan(first);
      w.focused = true;
      await vi.advanceTimersByTimeAsync(300);
      const settled = w.focus.mock.calls.length;
      await vi.advanceTimersByTimeAsync(2000);
      expect(w.focus.mock.calls.length).toBe(settled);
      w.focused = false; release();
      await vi.advanceTimersByTimeAsync(2000);
      expect(w.focus.mock.calls.length).toBe(settled);
    } finally { vi.useRealTimers(); }
  });

  it("stretches a window the platform reports as full screen but left at its old size", async () => {
    const w = fakeWindow();
    w.setFullScreen = (v: boolean) => { w.fullscreen = v; }; // reports full screen, never resizes
    await acquireWindowControls(w as never, () => {}, () => {});
    expect(w.bounds).toEqual(display);
  });
});
