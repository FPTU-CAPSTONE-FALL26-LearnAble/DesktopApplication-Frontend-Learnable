import { ipcMain, type BrowserWindow, type IpcMainInvokeEvent } from "electron";
import { DEMO_IPC } from "@shared/contracts/demo-recovery";
import type { createDemoRecovery } from "./coordinator";

export function registerDemoHandlers(demo: ReturnType<typeof createDemoRecovery>, getWindow: () => BrowserWindow | null, rendererUrl: string) {
  const expected = new URL(rendererUrl);
  function authorize(event: IpcMainInvokeEvent) {
    const win = getWindow();
    if (!win || win.isDestroyed() || event.sender !== win.webContents || event.senderFrame !== win.webContents.mainFrame) throw new Error("Untrusted demo request");
    const actual = new URL(event.senderFrame.url);
    if (actual.protocol !== expected.protocol || actual.host !== expected.host || actual.pathname !== expected.pathname || actual.search !== expected.search) throw new Error("Untrusted demo request");
  }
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
