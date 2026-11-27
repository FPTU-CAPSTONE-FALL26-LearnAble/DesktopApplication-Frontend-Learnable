import { ipcMain, type IpcMainInvokeEvent } from "electron";
import type { AppWindow } from "../desktop-shell/app-window";
import { IPC, MAX_TOKEN_LENGTH } from "@shared/contracts/desktop-api";
import { signInPairSchema, type RenewalOutcome } from "@shared/contracts/auth";
import type { SignInSession } from "../session/sign-in-session";

let registered = false;
/** The exam window's narrow view of main's sign-in session: access tokens out, issued pairs in, never a refresh token out. */
export function registerTokenHandlers(session: SignInSession, getWindow: () => AppWindow | null, rendererUrl: string): void {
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
    return session.token();
  });
  ipcMain.handle(IPC.tokenWrite, (event, ...args: unknown[]) => {
    authorize(event);
    const pair = args.length === 1 ? signInPairSchema.safeParse(args[0]) : undefined;
    if (!pair?.success) throw new Error("Invalid token write request.");
    return session.signIn(pair.data);
  });
  ipcMain.handle(IPC.tokenRefused, (event, ...args: unknown[]) => {
    authorize(event);
    if (args.length !== 1 || typeof args[0] !== "string" || args[0].length === 0 || args[0].length > MAX_TOKEN_LENGTH) {
      throw new Error("Invalid token refusal request.");
    }
    return session.refused(args[0]).then((outcome): RenewalOutcome =>
      outcome.kind === "renewed" ? { kind: "renewed", accessToken: outcome.accessToken } : { kind: outcome.kind });
  });
  ipcMain.handle(IPC.tokenClear, (event, ...args: unknown[]) => {
    authorize(event);
    if (args.length !== 0) throw new Error("Invalid token clear request.");
    return session.signOut();
  });
}
