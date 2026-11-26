import type { IpcMainInvokeEvent } from "electron";
import type { AppWindow } from "../desktop-shell/app-window";

/** Hash routes share a document; credentials and query changes do not. */
export function createRendererAuthorizer(getWindow: () => AppWindow | null, rendererUrl: string) {
  const expected = new URL(rendererUrl);
  return (event: IpcMainInvokeEvent): void => {
    const win = getWindow();
    if (!win || win.isDestroyed() || event.sender !== win.webContents || event.senderFrame !== win.webContents.mainFrame) throw new Error("Untrusted renderer request");
    let actual: URL;
    try { actual = new URL(event.senderFrame.url); }
    catch { throw new Error("Untrusted renderer document"); }
    if (actual.protocol !== expected.protocol || actual.host !== expected.host || actual.pathname !== expected.pathname || actual.search !== expected.search || actual.username || actual.password) throw new Error("Untrusted renderer document");
  };
}
