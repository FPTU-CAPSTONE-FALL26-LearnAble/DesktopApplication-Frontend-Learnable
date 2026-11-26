import { createRendererAuthorizer } from "../security/authorize-renderer";
import { ipcMain } from "electron";
import type { AppWindow } from "../desktop-shell/app-window";
import { DEMO_IPC } from "@shared/contracts/demo-recovery";
import type { createDemoRecovery } from "./coordinator";

export function registerDemoHandlers(demo: ReturnType<typeof createDemoRecovery>, getWindow: () => AppWindow | null, rendererUrl: string) {
  const authorize = createRendererAuthorizer(getWindow, rendererUrl);
  ipcMain.handle(DEMO_IPC.state, (event, ...args: unknown[]) => {
    authorize(event);
    if (args.length) throw new Error("Invalid demo request");
    return demo.state();
  });
  ipcMain.handle(DEMO_IPC.start, (event, ...args: unknown[]) => {
    authorize(event);
    if (args.length) throw new Error("Invalid demo request");
    return demo.start();
  });
  ipcMain.handle(DEMO_IPC.exit, (event, ...args: unknown[]) => {
    authorize(event);
    if (args.length !== 1 || typeof args[0] !== "string" || args[0].length !== 36 || args[0] !== demo.state().sessionId) throw new Error("Invalid demo session");
    return demo.exit(args[0]);
  });
}
