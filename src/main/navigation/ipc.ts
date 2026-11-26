import { ipcMain } from "electron";
import type { AppWindow } from "../desktop-shell/app-window";
import { closeResourceSchema, openResourceSchema, RESOURCE_IPC, type ResourceResult } from "@shared/contracts/resources";
import { createRendererAuthorizer } from "../security/authorize-renderer";
import type { createLockdown } from "../lockdown/coordinator";
import type { ResourceViews } from "./resource-views";

/**
 * Renderer requests carry only a URL to be checked against the main-held policy; they can never add rules.
 * The authorizer admits only the exam window's main frame, so resource views and frames are denied.
 */
export function registerResourceHandlers(lockdown: ReturnType<typeof createLockdown>, views: ResourceViews, getWindow: () => AppWindow | null, rendererUrl: string) {
  const authorize = createRendererAuthorizer(getWindow, rendererUrl);
  const stamps: number[] = [];
  const handle = (channel: string, action: (value: never) => boolean, parse: (value: unknown) => { lockdownId: string }) => {
    ipcMain.handle(channel, (event, ...args: unknown[]): ResourceResult => {
      try {
        authorize(event);
        if (args.length !== 1) throw new Error("Denied");
        const now = Date.now();
        while (stamps.length && stamps[0] <= now - 60_000) stamps.shift();
        if (stamps.length >= 60) throw new Error("Denied");
        stamps.push(now);
        const value = parse(args[0]);
        if (value.lockdownId !== lockdown.state().lockdownId) throw new Error("Denied");
        return { ok: true, open: action(value as never) };
      } catch { return { ok: false, error: "DENIED" }; }
    });
  };
  handle(RESOURCE_IPC.open, ((value: { url: string }) => views.open(value.url)) as never, value => openResourceSchema.parse(value));
  handle(RESOURCE_IPC.close, (() => { views.close(); return false; }) as never, value => closeResourceSchema.parse(value));
  let unsubscribe: (() => void) | undefined;
  ipcMain.on(RESOURCE_IPC.subscribe, event => {
    try {
      authorize(event);
      unsubscribe?.();
      const frame = event.senderFrame;
      unsubscribe = lockdown.onBlocked(blocked => {
        try { authorize(event); if (event.senderFrame === frame) frame?.send(RESOURCE_IPC.blocked, blocked); } catch { unsubscribe?.(); unsubscribe = undefined; }
      });
    } catch { /* Unauthorized subscriptions receive nothing. */ }
  });
  ipcMain.on(RESOURCE_IPC.unsubscribe, event => { try { authorize(event); unsubscribe?.(); unsubscribe = undefined; } catch { /* No authority. */ } });
}
