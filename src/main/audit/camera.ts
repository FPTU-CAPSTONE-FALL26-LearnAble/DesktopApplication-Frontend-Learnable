import { ipcMain, type IpcMainInvokeEvent } from "electron";
import type { AppWindow } from "../desktop-shell/app-window";
import { IPC } from "@shared/contracts/desktop-api";
import { createRendererAuthorizer } from "../security/authorize-renderer";
import type { AuditBindings, createAuditStore } from "./store";

const WINDOW_MS = 60_000;
const PER_WINDOW = 30;

/**
 * Camera on and off, as the exam window reports them, go into main's private local audit and nowhere else
 * (ADR 0011). Gesture use is never recorded. Repeated offs do not count, and a rolling budget keeps a looping
 * renderer from evicting other audit events; changes over budget are disclosed on the next recorded one.
 */
export function registerCameraAudit(ports: {
  audit: Pick<ReturnType<typeof createAuditStore>, "append"> | undefined;
  getWindow: () => AppWindow | null;
  rendererUrl: string;
  bindings: () => AuditBindings;
  /** Monotonic milliseconds. */
  now: () => number;
}): void {
  const authorize = createRendererAuthorizer(ports.getWindow, ports.rendererUrl);
  let camera: "on" | "off" = "off";
  let suppressed = 0;
  const stamps: number[] = [];
  ipcMain.on(IPC.cameraState, (event, state: unknown) => {
    try {
      authorize(event as unknown as IpcMainInvokeEvent);
      // A repeated off (unmount, keyboard-only start) is not a change. A repeated on is kept: after a renderer reload
      // main may still think the camera is on, and a real camera-on must not go unrecorded.
      if ((state !== "on" && state !== "off") || (state === "off" && camera === "off")) return;
      camera = state;
      const now = ports.now();
      while (stamps.length && stamps[0] <= now - WINDOW_MS) stamps.shift();
      if (stamps.length >= PER_WINDOW) { suppressed++; return; }
      stamps.push(now);
      ports.audit?.append({
        ...ports.bindings(), type: `camera.${state}`, source: "renderer",
        ...(suppressed > 0 && { metadata: { suppressedChanges: String(suppressed) } }),
      });
      suppressed = 0;
    } catch { /* An untrusted sender or an audit failure is never surfaced to the renderer. */ }
  });
}
