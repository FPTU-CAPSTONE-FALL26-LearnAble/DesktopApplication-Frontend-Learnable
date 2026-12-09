import { Menu, screen, type BrowserWindow } from "electron";
import type { WindowControlFailure } from "@shared/contracts/lockdown";

const FOCUS_RETRIES = 40, FOCUS_RETRY_MS = 150;

/**
 * Puts the exam window above the taskbar and gives it, and its page, the keyboard: now, and again every 150 ms for up to
 * 6 s until both hold focus. Windows moves focus to Explorer when full screen starts and again when the companion
 * restarts it (touchpad gesture settings), so this runs after each. Stops by itself once the lockdown no longer holds
 * the window on top. Returns a function that stops it earlier.
 */
export function claimFocus(win: BrowserWindow, cancelled: () => boolean = () => false): () => void {
  const grab = () => {
    if (cancelled() || win.isDestroyed() || !win.isAlwaysOnTop()) return true;
    win.setAlwaysOnTop(true, "screen-saver");
    win.show(); win.moveTop(); win.focus(); win.webContents.focus();
    return win.isFocused() && win.webContents.isFocused();
  };
  if (grab()) return () => {};
  let tries = 0;
  const timer = setInterval(() => { if (grab() || ++tries >= FOCUS_RETRIES) clearInterval(timer); }, FOCUS_RETRY_MS);
  return () => clearInterval(timer);
}

/** Fullscreen supplies a frameless presentation; leaving it restores the ordinary frame.
 * Every mutation registers its inverse first, including partially failing acquisitions. */
export async function acquireWindowControls(win: BrowserWindow, failed: (how: WindowControlFailure) => void, focus: (focused: boolean) => void, signal?: AbortSignal): Promise<() => void> {
  const rollback: (() => void)[] = [];
  let released = false, entering = true;
  const undo = () => {
    if (released) return;
    released = true;
    const errors: unknown[] = [];
    for (const restore of rollback.reverse()) { try { restore(); } catch (error) { errors.push(error); } }
    // A lost window has no remaining controls; a live window that cannot restore
    // must terminate its owned renderer/window rather than silently stay restricted.
    if (errors.length && !win.isDestroyed()) win.destroy();
  };
  function change(apply: () => void, restore: () => void) { rollback.push(restore); apply(); }
  function listen(name: string, listener: (...args: any[]) => void) {
    win.on(name as "close", listener);
    rollback.push(() => win.removeListener(name as "close", listener));
  }
  try {
    if (signal?.aborted) throw new Error("Entry cancelled");
    signal?.addEventListener("abort", undo, { once: true });
    rollback.push(() => signal?.removeEventListener("abort", undo));
    if (win.isDestroyed()) throw new Error("No exam window");
    const resizable = win.isResizable(), minimizable = win.isMinimizable(), maximizable = win.isMaximizable(), closable = win.isClosable(), menuVisible = win.isMenuBarVisible(), fullscreen = win.isFullScreen(), bounds = win.getBounds();
    const menu = Menu.getApplicationMenu();
    listen("close", (event: { preventDefault(): void }) => event.preventDefault());
    listen("minimize", () => { if (!released) { win.restore(); failed("minimize"); } });
    // "Show desktop" style gestures hide or minimize every window rather than this one; bring the exam window back.
    listen("hide", () => { if (!released && !win.isDestroyed()) { win.show(); failed("hide"); } });
    listen("resize", () => { if (!entering && !released && (!win.isFullScreen() || win.isResizable())) failed("resize"); });
    listen("leave-full-screen", () => { if (!entering && !released) failed("leave-full-screen"); });
    listen("blur", () => focus(false));
    listen("focus", () => focus(true));
    change(() => win.setMenu(null), () => { win.setMenu(menu); win.setMenuBarVisibility(menuVisible); });
    // Above ordinary windows so a click or gesture elsewhere does not leave exam content partly covered. Task Manager and
    // Windows security stay reachable: they are activated after this window and are not forced behind it.
    const onTop = win.isAlwaysOnTop();
    change(() => win.setAlwaysOnTop(true, "screen-saver"), () => win.setAlwaysOnTop(onTop));
    change(() => win.setClosable(false), () => win.setClosable(closable));
    change(() => win.setMinimizable(false), () => win.setMinimizable(minimizable));
    // Size limits are lifted while entering (restored on release): Windows keeps a window that cannot be resized, or
    // that has a minimum size, at its old size while still reporting it as full screen.
    const [minWidth, minHeight] = win.getMinimumSize();
    change(() => win.setMinimumSize(0, 0), () => win.setMinimumSize(minWidth, minHeight));
    rollback.push(() => { win.setFullScreen(fullscreen); if (!fullscreen) win.setBounds(bounds); });
    await new Promise<void>((resolve, reject) => {
      const done = () => { clearTimeout(timeout); win.removeListener("enter-full-screen", done); resolve(); };
      const timeout = setTimeout(() => { win.removeListener("enter-full-screen", done); reject(new Error("Fullscreen unavailable")); }, 2000);
      rollback.push(() => { clearTimeout(timeout); win.removeListener("enter-full-screen", done); reject(new Error("Entry cancelled")); });
      win.once("enter-full-screen", done);
      try { win.setFullScreen(true); if (win.isFullScreen()) done(); }
      catch (error) { clearTimeout(timeout); win.removeListener("enter-full-screen", done); reject(error); }
    });
    // Fill the whole display the window is on, even where the platform reports full screen without resizing.
    const display = screen.getDisplayMatching(win.getBounds()).bounds;
    const filled = win.getBounds();
    if (filled.width < display.width || filled.height < display.height) win.setBounds(display);
    // Locked only once full screen: from here on any resize or leaving full screen is a failure.
    change(() => win.setMaximizable(false), () => win.setMaximizable(maximizable));
    change(() => win.setResizable(false), () => win.setResizable(resizable));
    if (released || win.isDestroyed() || !win.isFullScreen() || win.isResizable() || win.isMinimizable() || win.isMaximizable() || win.isClosable() || !win.isAlwaysOnTop()) throw new Error("Window controls unavailable");
    // Entering full screen hands focus to the shell (Explorer / taskbar) on Windows, often after the window already
    // reports full screen, so one call is too early and the keyboard never reaches the page.
    const stopClaiming = claimFocus(win, () => released);
    rollback.push(stopClaiming);
    entering = false;
    return undo;
  } catch (error) { undo(); throw error; }
}
