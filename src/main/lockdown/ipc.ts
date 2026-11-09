import { createRendererAuthorizer } from "../security/authorize-renderer";
import { ipcMain, type BrowserWindow } from "electron";
import { signedDocumentRequestSchema, entrySchema, LOCKDOWN_IPC, sessionRequestSchema, type LockdownResult } from "@shared/contracts/lockdown";
import type { createLockdown } from "./coordinator";

export function registerLockdownHandlers(lockdown: ReturnType<typeof createLockdown>, getWindow: () => BrowserWindow | null, rendererUrl: string) {
  const authorize = createRendererAuthorizer(getWindow, rendererUrl);
  // Bound each operation independently so receipt failures cannot starve emergency release.
  const requests = new Map<string, { fingerprint: string; result: Promise<LockdownResult> }>();
  function register<T extends { requestId: string }>(channel: string, parse: (value: unknown) => T, action: (value: T) => unknown, limit = 128) {
    let admitted = 0;
    ipcMain.handle(channel, async (event, ...args: unknown[]): Promise<LockdownResult> => {
      try {
        authorize(event);
        if (args.length !== 1) throw new Error("Denied");
        const value = parse(args[0]);
        const fingerprint = JSON.stringify([channel, value]);
        const prior = requests.get(value.requestId);
        if (prior) {
          if (prior.fingerprint !== fingerprint) throw new Error("Denied");
          // Wait for the original request, then return current state so a stale Active
          // response cannot revive answering after emergency release or suspension.
          const original = await prior.result;
          if (!original.ok) return original;
          return { ok: true, state: lockdown.state() };
        }
        if (admitted >= limit) throw new Error("Denied");
        admitted++;
        const result = Promise.resolve().then(() => action(value)).then((): LockdownResult => ({ ok: true, state: lockdown.state() }), (): LockdownResult => ({ ok: false, error: "UNAVAILABLE", retryable: false }));
        requests.set(value.requestId, { fingerprint, result });
        return result;
      } catch { return { ok: false, error: "DENIED", retryable: false }; }
    });
  }
  register(LOCKDOWN_IPC.entry, value => entrySchema.parse(value), ({ preflightId }) => lockdown.requestEntry(preflightId));
  register(LOCKDOWN_IPC.admission, value => signedDocumentRequestSchema.parse(value), ({ lockdownId, document }) => lockdown.presentAdmission(lockdownId, document));
  register(LOCKDOWN_IPC.submission, value => signedDocumentRequestSchema.parse(value), ({ lockdownId, document }) => lockdown.presentSubmission(lockdownId, document), 32);
  register(LOCKDOWN_IPC.failed, value => sessionRequestSchema.parse(value), ({ lockdownId }) => lockdown.admissionFailed(lockdownId));
  register(LOCKDOWN_IPC.exit, value => {
    const request = sessionRequestSchema.parse(value);
    if (request.lockdownId !== lockdown.state().lockdownId) throw new Error("Denied");
    return request;
  }, ({ lockdownId }) => lockdown.emergencyExit(lockdownId));
  ipcMain.handle(LOCKDOWN_IPC.state, (event, ...args: unknown[]) => { authorize(event); if (args.length) throw new Error("Denied"); return lockdown.state(); });
  let unsubscribe: (() => void) | undefined;
  ipcMain.on(LOCKDOWN_IPC.subscribe, (event, ...args: unknown[]) => {
    try {
      authorize(event); if (args.length) return;
      unsubscribe?.();
      const frame = event.senderFrame;
      unsubscribe = lockdown.onState(state => {
        try { authorize(event); if (event.senderFrame === frame) frame?.send(LOCKDOWN_IPC.changed, state); } catch { unsubscribe?.(); unsubscribe = undefined; }
      });
    } catch { /* Unauthorized subscriptions receive nothing. */ }
  });
  ipcMain.on(LOCKDOWN_IPC.unsubscribe, (event, ...args: unknown[]) => { try { authorize(event); if (!args.length) { unsubscribe?.(); unsubscribe = undefined; } } catch { /* No authority. */ } });
}
