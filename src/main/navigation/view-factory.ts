import { randomUUID } from "node:crypto";
import { WebContentsView, session as electronSession } from "electron";
import { FRAME, getPageBounds, type AppWindow } from "../desktop-shell/app-window";
import type { BlockedKind } from "@shared/contracts/resources";
import { guardContents, guardSession } from "./enforcement";
import type { ResourcePolicy } from "./resource-policy";

export interface ViewHandle { load(url: string): Promise<void>; close(): void }
export interface ViewFactoryPorts { host: AppWindow; policy(): ResourcePolicy; report(kind: BlockedKind, url: string): void; onEscape(): void }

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
    // The right half of the page area, inside the window frame, with the page's rounded corners.
    const page = getPageBounds(ports.host);
    view.setBounds({ x: page.x + Math.floor(page.width / 2), y: page.y, width: Math.ceil(page.width / 2), height: page.height });
    view.setBorderRadius(FRAME.radius);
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
