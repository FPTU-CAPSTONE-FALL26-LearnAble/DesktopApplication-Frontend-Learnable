import { randomUUID } from "node:crypto";
import { WebContentsView, session as electronSession, type BrowserWindow } from "electron";
import type { BlockedKind } from "@shared/contracts/resources";
import { guardContents, guardSession } from "./enforcement";
import type { ResourcePolicy } from "./resource-policy";

export interface ViewHandle { load(url: string): Promise<void>; close(): void }
export interface ViewFactoryPorts { host: BrowserWindow; policy(): ResourcePolicy; report(kind: BlockedKind, url: string): void; onEscape(): void }

/**
 * Approved resource views get their own in-memory session, no preload, no node access and no
 * opener relationship, so page content cannot reach the desktop bridge or the exam window.
 */
export function createViewFactory(ports: ViewFactoryPorts): () => ViewHandle {
  return () => {
    const partition = `resource-${randomUUID()}`;
    const view = new WebContentsView({
      webPreferences: {
        partition, sandbox: true, contextIsolation: true, nodeIntegration: false, nodeIntegrationInSubFrames: false,
        webSecurity: true, allowRunningInsecureContent: false, webviewTag: false, devTools: false, spellcheck: false,
      },
    });
    const options = { context: "resource-view" as const, restricted: () => true, policy: ports.policy, report: ports.report };
    const resourceSession = electronSession.fromPartition(partition);
    guardSession(resourceSession, options);
    guardContents(view.webContents, options);
    // Keyboard users can always return to the exam without a pointer.
    view.webContents.on("before-input-event", (event, input) => {
      if (input.type === "keyDown" && input.key === "Escape") { event.preventDefault(); ports.onEscape(); }
    });
    const { width, height } = ports.host.getContentBounds();
    view.setBounds({ x: Math.floor(width / 2), y: 0, width: Math.ceil(width / 2), height });
    ports.host.contentView.addChildView(view);
    let closed = false;
    return {
      load: url => view.webContents.loadURL(url),
      close() {
        if (closed) return;
        closed = true;
        try { if (!ports.host.isDestroyed()) ports.host.contentView.removeChildView(view); } catch { /* The window is already gone. */ }
        try { view.webContents.close(); } catch { /* Already destroyed. */ }
        void resourceSession.clearStorageData().catch(() => {});
      },
    };
  };
}
