import { Menu, screen, type BrowserWindow } from "electron";
import type { WindowControlFailure } from "@shared/contracts/lockdown";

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
    // Entering full screen can leave focus on the previous window or on nothing; without it the keyboard does not
    // reach the page. Focus the window, then the page itself so Tab and shortcuts work immediately.
    win.focus();
    win.webContents.focus();
    entering = false;
    return undo;
  } catch (error) { undo(); throw error; }
}
