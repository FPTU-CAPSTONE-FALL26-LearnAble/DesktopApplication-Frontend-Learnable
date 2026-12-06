import { BrowserWindow, Menu, app } from "electron";
import { createWindow, getMainWindow } from "./window";
import { configurePermissions } from "./permissions";
import { registerIpcHandlers } from "./ipc";
/** Recovery must be accepted on Windows before any real kiosk restrictions return. */
export function startDesktopShell(onReady: () => void = () => {}): void {
  if (!app.requestSingleInstanceLock()) { app.quit(); return; }
  const kiosk = false;
  app.on("second-instance", () => {
    const window = getMainWindow();
    if (window) { if (window.isMinimized()) window.restore(); window.focus(); }
  });
  app.whenReady().then(() => {
    app.setAccessibilitySupportEnabled?.(true);
    configurePermissions();
    if (kiosk) Menu.setApplicationMenu(null);
    registerIpcHandlers();
    onReady();
    createWindow(kiosk);
    app.on("activate", () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(kiosk); });
  });
  app.on("window-all-closed", () => app.quit());
}
