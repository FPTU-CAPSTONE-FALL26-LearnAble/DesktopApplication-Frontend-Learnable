import { ipcMain } from "electron";
import type { AppWindow } from "../desktop-shell/app-window";
import { SCREEN_READER_IPC } from "@shared/contracts/screen-reader";
import { createRendererAuthorizer } from "../security/authorize-renderer";
import type { ScreenReaderWatch } from "./watch";

/** The exam window may ask whether a screen reader runs and hear when that changes. It can tell main nothing. */
export function registerScreenReaderHandlers(watch: Pick<ScreenReaderWatch, "active" | "onChange">, getWindow: () => AppWindow | null, rendererUrl: string) {
  const authorize = createRendererAuthorizer(getWindow, rendererUrl);
  ipcMain.handle(SCREEN_READER_IPC.state, (event, ...args: unknown[]) => {
    try { authorize(event); return args.length === 0 && watch.active(); } catch { return false; }
  });
  let unsubscribe: (() => void) | undefined;
  ipcMain.on(SCREEN_READER_IPC.subscribe, event => {
    try {
      authorize(event);
      unsubscribe?.();
      const frame = event.senderFrame;
      unsubscribe = watch.onChange(active => {
        try { authorize(event); if (event.senderFrame === frame) frame?.send(SCREEN_READER_IPC.changed, active); } catch { unsubscribe?.(); unsubscribe = undefined; }
      });
    } catch { /* Unauthorized subscriptions receive nothing. */ }
  });
  ipcMain.on(SCREEN_READER_IPC.unsubscribe, event => { try { authorize(event); unsubscribe?.(); unsubscribe = undefined; } catch { /* No authority. */ } });
}
