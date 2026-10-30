import { ipcMain, type BrowserWindow, type IpcMainInvokeEvent } from "electron";
import { IPC, MAX_TOKEN_LENGTH } from "@shared/contracts/desktop-api";
import type { TokenVault } from "./tokenVault";

let registered = false;
export function registerTokenHandlers(vault: TokenVault, getWindow: () => BrowserWindow | null, rendererUrl: string): void {
  if (registered) return;
  registered = true;
  const expected = new URL(rendererUrl);
  function authorize(event: IpcMainInvokeEvent): void {
    const window = getWindow();
    if (!window || window.isDestroyed() || event.sender !== window.webContents || event.senderFrame !== window.webContents.mainFrame) {
      throw new Error("Untrusted token request.");
    }
    let actual: URL;
    try { actual = new URL(event.senderFrame.url); }
    catch { throw new Error("Untrusted token request."); }
    if (actual.protocol !== expected.protocol || actual.host !== expected.host || actual.origin !== expected.origin || actual.pathname !== expected.pathname) {
      throw new Error("Untrusted token request.");
    }
  }
  ipcMain.handle(IPC.tokenRead, (event, ...args: unknown[]) => {
    authorize(event);
    if (args.length !== 0) throw new Error("Invalid token read request.");
    return vault.read();
  });
  ipcMain.handle(IPC.tokenWrite, (event, ...args: unknown[]) => {
    authorize(event);
    if (args.length !== 1 || typeof args[0] !== "string" || args[0].length === 0 || args[0].length > MAX_TOKEN_LENGTH) {
      throw new Error("Invalid token write request.");
    }
    return vault.write(args[0]);
  });
  ipcMain.handle(IPC.tokenClear, (event, ...args: unknown[]) => {
    authorize(event);
    if (args.length !== 0) throw new Error("Invalid token clear request.");
    return vault.clear();
  });
}
