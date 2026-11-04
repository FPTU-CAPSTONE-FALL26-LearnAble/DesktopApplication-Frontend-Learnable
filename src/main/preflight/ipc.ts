import { ipcMain, type BrowserWindow, type IpcMainInvokeEvent } from "electron";
import { PREFLIGHT_IPC } from "@shared/contracts/preflight";
import type { createPreflight } from "./coordinator";

export function registerPreflightHandlers(preflight: ReturnType<typeof createPreflight>, getWindow: () => BrowserWindow | null, rendererUrl: string, canPrepare: () => boolean = () => true) {
  const expected = new URL(rendererUrl);
  function authorize(event: IpcMainInvokeEvent) {
    const window = getWindow();
    if (!window || window.isDestroyed() || event.sender !== window.webContents || event.senderFrame !== window.webContents.mainFrame) throw new Error("Untrusted pre-flight request");
    const actual = new URL(event.senderFrame.url);
    if (actual.protocol !== expected.protocol || actual.host !== expected.host || actual.pathname !== expected.pathname || actual.search !== expected.search) throw new Error("Untrusted pre-flight document");
  }
  ipcMain.handle(PREFLIGHT_IPC.prepare, (event, ...args: unknown[]) => {
    authorize(event);
    if (!canPrepare()) throw new Error("Existing restriction session must be recovered");
    if (args.length !== 2) throw new Error("Invalid pre-flight request");
    return preflight.prepare(args[0], args[1]);
  });
  ipcMain.handle(PREFLIGHT_IPC.entry, (event, ...args: unknown[]) => {
    authorize(event);
    if (!canPrepare()) throw new Error("Existing restriction session must be recovered");
    if (args.length !== 1) throw new Error("Invalid entry request");
    return preflight.requestEntry(args[0]);
  });
}
