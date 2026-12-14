import { ipcMain } from "electron";
import type { BrowserWindow } from "electron";
import { SHIFT_IMAGE_IPC, type ShiftImageResult } from "@shared/contracts/shift-image";
import { createRendererAuthorizer } from "../security/authorize-renderer";
import type { ShiftImageCache } from "./cache";

/** Hands the exam window the shift image of the schedule main admitted. The link and the download stay in main. */
export function registerShiftImageHandlers(cache: ShiftImageCache, admittedSchedule: () => string | null,
  getWindow: () => BrowserWindow | null, rendererUrl: string, log?: (...parts: unknown[]) => void) {
  const authorize = createRendererAuthorizer(getWindow, rendererUrl);
  ipcMain.handle(SHIFT_IMAGE_IPC.get, async (event, ...args: unknown[]): Promise<ShiftImageResult> => {
    try {
      authorize(event);
      if (args.length !== 0) throw new Error("Denied");
      const scheduleId = admittedSchedule();
      if (!scheduleId) throw new Error("Denied: no admitted schedule");
      const image = await cache.get(scheduleId);
      return image ? { ok: true, type: image.type, bytes: image.bytes } : { ok: false, error: "NONE" };
    } catch (error) { log?.("get denied:", error); return { ok: false, error: "DENIED" }; }
  });
}
