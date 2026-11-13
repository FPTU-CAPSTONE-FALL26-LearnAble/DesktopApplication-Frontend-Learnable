import { createRendererAuthorizer } from "../security/authorize-renderer";
import { ipcMain, type BrowserWindow } from "electron";
import { signedDocumentRequestSchema, signInRequestSchema, entrySchema, uiObservationSchema, LOCKDOWN_IPC, sessionRequestSchema, type LockdownResult } from "@shared/contracts/lockdown";
import { createHash } from "node:crypto";
import { LockdownError, type createLockdown } from "./coordinator";

export function registerLockdownHandlers(lockdown: ReturnType<typeof createLockdown>, getWindow: () => BrowserWindow | null, rendererUrl: string) {
  const authorize = createRendererAuthorizer(getWindow, rendererUrl);
  // Bound each operation independently so receipt failures cannot starve emergency release.
  const requests = new Map<string, { fingerprint: string; result: Promise<LockdownResult> }>();
  /** `windowMs` turns the budget into a rolling window so staff can retry after a typing error. */
  function register<T extends { requestId: string }>(channel: string, parse: (value: unknown) => T, action: (value: T) => unknown, limit = 128, windowMs?: number) {
    let admitted = 0;
    const stamps: number[] = [];
    ipcMain.handle(channel, async (event, ...args: unknown[]): Promise<LockdownResult> => {
      try {
        authorize(event);
        if (args.length !== 1) throw new Error("Denied");
        const value = parse(args[0]);
        // Hashed so credential-bearing payloads are not retained in the request cache.
        const fingerprint = createHash("sha256").update(JSON.stringify([channel, value])).digest("hex");
        const prior = requests.get(value.requestId);
        if (prior) {
          if (prior.fingerprint !== fingerprint) throw new Error("Denied");
          // Wait for the original request, then return current state so a stale Active
          // response cannot revive answering after emergency release or suspension.
          const original = await prior.result;
          if (!original.ok) return original;
          return { ok: true, state: lockdown.state() };
        }
        if (windowMs) {
          const cutoff = Date.now() - windowMs;
          while (stamps.length && stamps[0] <= cutoff) stamps.shift();
          if (stamps.length >= limit) throw new Error("Denied");
          stamps.push(Date.now());
        } else {
          if (admitted >= limit) throw new Error("Denied");
          admitted++;
        }
        const result = Promise.resolve().then(() => action(value)).then((): LockdownResult => ({ ok: true, state: lockdown.state() }), (error): LockdownResult => error instanceof LockdownError
          ? { ok: false, error: "DENIED", retryable: error.code === "not-restored" || error.code === "time-uncertain", detail: error.code }
          : { ok: false, error: "UNAVAILABLE", retryable: false });
        requests.set(value.requestId, { fingerprint, result });
        return result;
      } catch { return { ok: false, error: "DENIED", retryable: false }; }
    });
  }
  register(LOCKDOWN_IPC.entry, value => entrySchema.parse(value), ({ preflightId }) => lockdown.requestEntry(preflightId));
  register(LOCKDOWN_IPC.admission, value => signedDocumentRequestSchema.parse(value), ({ lockdownId, document }) => lockdown.presentAdmission(lockdownId, document));
  register(LOCKDOWN_IPC.submission, value => signedDocumentRequestSchema.parse(value), ({ lockdownId, document }) => lockdown.presentSubmission(lockdownId, document), 32);
  // Status, resume and exit get rolling budgets (status is polled for connectivity) that never share capacity with emergency exit.
  register(LOCKDOWN_IPC.status, value => signedDocumentRequestSchema.parse(value), ({ lockdownId, document }) => lockdown.presentSessionStatus(lockdownId, document), 30, 60_000);
  // Renderer-sourced hints get their own budget so they can neither starve status nor emergency exit.
  register(LOCKDOWN_IPC.observation, value => uiObservationSchema.parse(value), ({ lockdownId, observation }) => lockdown.reportObservation(lockdownId, observation), 30, 60_000);
  register(LOCKDOWN_IPC.resume, value => signedDocumentRequestSchema.parse(value), ({ lockdownId, document }) => lockdown.requestResume(lockdownId, document), 8, 60_000);
  register(LOCKDOWN_IPC.staffExit, value => signedDocumentRequestSchema.parse(value), ({ lockdownId, document }) => lockdown.requestStaffExit(lockdownId, document), 8, 60_000);
  // A typing error at the re-sign-in prompt must not lock the student out, nor may the prompt flood the exam service.
  register(LOCKDOWN_IPC.signIn, value => signInRequestSchema.parse(value), ({ lockdownId, pair }) => lockdown.resumeSignIn(lockdownId, pair), 8, 60_000);
  register(LOCKDOWN_IPC.failed, value => sessionRequestSchema.parse(value), ({ lockdownId }) => lockdown.admissionFailed(lockdownId));
  register(LOCKDOWN_IPC.reconcile, value => sessionRequestSchema.parse(value), ({ lockdownId }) => lockdown.reconcileAttempt(lockdownId), 30, 60_000);
  // Main reads the receipt itself; its own budget keeps retries from starving status or emergency exit.
  register(LOCKDOWN_IPC.confirmSubmission, value => sessionRequestSchema.parse(value), ({ lockdownId }) => lockdown.confirmSubmission(lockdownId), 30, 60_000);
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
