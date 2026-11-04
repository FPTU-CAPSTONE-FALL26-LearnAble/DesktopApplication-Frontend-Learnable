import { ipcMain } from "electron";
import { IPC } from "@shared/contracts/desktop-api";

let registered = false;

export function registerIpcHandlers(): void {
  if (registered) return;
  registered = true;
  // Compatibility notifications only. Renderer assertions cannot acquire controls.
  // Real close protection is gated on future main-owned restriction acceptance.
  ipcMain.on(IPC.examStarted, () => {});
  ipcMain.on(IPC.examSubmitted, () => {});
  ipcMain.on(IPC.cameraState, () => {});
}
