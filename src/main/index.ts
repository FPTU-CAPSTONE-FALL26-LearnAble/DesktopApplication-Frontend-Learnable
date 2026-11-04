import { app, globalShortcut } from "electron";
import { createDemoRecovery } from "./demo-recovery/coordinator";
import { registerDemoHandlers } from "./demo-recovery/ipc";
import { launchWatchdog } from "./demo-recovery/watchdog";
import path from "node:path";
import { uptime } from "node:os";
import { startDesktopShell } from "./desktop-shell/lifecycle";
import { getMainWindow, getRendererUrl } from "./desktop-shell/window";
import { createTokenVault } from "./secure-storage/tokenVault";
import { registerTokenHandlers } from "./secure-storage/ipc";
import { createPreflight } from "./preflight/coordinator";
import { registerPreflightHandlers } from "./preflight/ipc";
declare const __POLICY_KEYS__: Record<string, string>;
startDesktopShell(() => {
  const vault = createTokenVault({ filePath: path.join(app.getPath("userData"), "auth-token.enc") });
  registerTokenHandlers(vault, getMainWindow, getRendererUrl());
  const policyClock = Date.now() - uptime() * 1000;
  registerPreflightHandlers(createPreflight({
    keys: app.isPackaged ? {} : __POLICY_KEYS__,
    now: () => Math.floor(policyClock + uptime() * 1000),
    observe: async () => ({}),
  }), getMainWindow, getRendererUrl());
  const shortcut = "Control+Alt+Shift+F12";
  const demo = createDemoRecovery({
    now: () => Math.floor(uptime() * 1000),
    registerEscape: exit => globalShortcut.register(shortcut, exit) && globalShortcut.isRegistered(shortcut),
    unregisterEscape: () => globalShortcut.unregister(shortcut),
    launch: async (failed, expired, deadline) => {
      const window = getMainWindow();
      if (!window || process.platform !== "win32") throw new Error("Windows watchdog required");
      const watchdog = await launchWatchdog(window.webContents, failed, expired, deadline);
      // Main releases slightly before the independent hard cap to allow normal cleanup.
      const limit = setTimeout(expired, Math.max(0, deadline - uptime() * 1000 - 1000));
      return { release() { clearTimeout(limit); watchdog.release(); } };
    },
  });
  registerDemoHandlers(demo, getMainWindow, getRendererUrl());
  app.on("before-quit", () => demo.exit(demo.state().sessionId));
});
