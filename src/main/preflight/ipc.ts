import { createRendererAuthorizer } from "../security/authorize-renderer";
import { ipcMain } from "electron";
import type { AppWindow } from "../desktop-shell/app-window";
import { PREFLIGHT_IPC } from "@shared/contracts/preflight";
import type { createPreflight } from "./coordinator";

export function registerPreflightHandlers(preflight: ReturnType<typeof createPreflight>, getWindow: () => AppWindow | null, rendererUrl: string, canPrepare: () => boolean = () => true) {
  const authorize = createRendererAuthorizer(getWindow, rendererUrl);
  ipcMain.handle(PREFLIGHT_IPC.prepareSchedule, (event, ...args: unknown[]) => {
    authorize(event);
    if (!canPrepare()) throw new Error("Existing restriction session must be recovered");
    if (args.length !== 1) throw new Error("Invalid schedule review request");
    return preflight.prepareSchedule(args[0]);
  });
  ipcMain.handle(PREFLIGHT_IPC.entry, (event, ...args: unknown[]) => {
    authorize(event);
    if (!canPrepare()) throw new Error("Existing restriction session must be recovered");
    if (args.length !== 1) throw new Error("Invalid entry request");
    return preflight.requestEntry(args[0]);
  });
}
