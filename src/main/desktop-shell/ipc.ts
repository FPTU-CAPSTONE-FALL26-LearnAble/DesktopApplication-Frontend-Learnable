import { ipcMain } from "electron";
import { IPC } from "@shared/contracts/desktop-api";

let registered = false;

export function registerIpcHandlers(): void {
  if (registered) return;
  registered = true;
  // Compatibility notifications only. Renderer assertions cannot acquire controls.
  // The main-owned restriction coordinator controls window protection separately.
  ipcMain.on(IPC.examStarted, () => {});
  // Camera state is handled by the local audit (audit/camera.ts), registered once main has created it.
}
