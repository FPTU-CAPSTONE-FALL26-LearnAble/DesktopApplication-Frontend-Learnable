import { BrowserWindow, Menu, app } from "electron";
import { createWindow, getMainWindow } from "./window";
import { configurePermissions } from "./permissions";
import { registerIpcHandlers } from "./ipc";
/** Packaged exams always use kiosk; development can opt in with --kiosk. */
export function startDesktopShell(onReady: () => void = () => {}): void {
  if (!app.requestSingleInstanceLock()) { app.quit(); return; }
  const kiosk = app.isPackaged || process.argv.includes("--kiosk");
  app.on("second-instance", () => {
    const window = getMainWindow();
    if (window) { if (window.isMinimized()) window.restore(); window.focus(); }
  });
  app.whenReady().then(() => {
    configurePermissions();
    if (kiosk) Menu.setApplicationMenu(null);
    registerIpcHandlers();
    onReady();
    createWindow(kiosk);
    app.on("activate", () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(kiosk); });
  });
  app.on("window-all-closed", () => app.quit());
}
