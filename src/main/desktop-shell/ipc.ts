import { ipcMain } from "electron";
import { IPC } from "@shared/contracts/desktop-api";

let registered = false;

export function registerIpcHandlers(): void {
  if (registered) return;
  registered = true;
  // Compatibility notifications only. Renderer assertions cannot acquire controls.
  // The main-owned restriction coordinator controls window protection separately.
  ipcMain.on(IPC.examStarted, () => {});
  ipcMain.on(IPC.examSubmitted, () => {});
  ipcMain.on(IPC.cameraState, () => {});
}
