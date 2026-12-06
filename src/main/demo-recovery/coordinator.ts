import { randomUUID } from "node:crypto";
import { LEASE_MIN_MS, PRODUCTION_LEASE_MAX_MS } from "./lease";
import type { DemoObservation, DemoReason, DemoState } from "@shared/contracts/demo-recovery";

export interface Watchdog { release(): void }
interface RecoveryPorts {
  /** Default length of the one immutable lease when `start` is given none. Defaults to the ceiling. */
  leaseMs?: number;
  now(): number;
  registerEscape(exit: () => void): boolean;
  unregisterEscape(): void;
  launch(failed: () => void, expired: () => void, deadline: number, leaseMs: number): Promise<Watchdog>;
}

/** Restriction-free recovery only. No attempt, admission, answer or receipt authority. */
export function createDemoRecovery(ports: RecoveryPorts) {
  let leaseMs = ports.leaseMs ?? PRODUCTION_LEASE_MAX_MS;
  let current: DemoState = { phase: "idle", sequence: 0, restrictionFree: true, sessionId: null, deadline: null, leaseMs, reason: null };
  let watchdog: Watchdog | undefined;
  let pending: Promise<DemoState> | undefined;
  let began = 0;
  const observations: DemoObservation[] = [];
  const listeners = new Set<(value: DemoState) => void>();
  const state = (): DemoState => ({ ...current });
  function publish(phase: DemoState["phase"], reason: DemoReason | null = null) {
    current = { ...current, phase, reason, sequence: current.sequence + 1 };
    observations.push({ sequence: current.sequence, sessionId: current.sessionId, utc: new Date().toISOString(), elapsedMs: Math.max(0, ports.now() - began), source: "main", type: phase, reason });
    if (observations.length > 128) observations.shift();
    for (const listener of listeners) { try { listener(state()); } catch { /* Recovery cannot be blocked by observers. */ } }
  }
  function release(reason: DemoReason) {
    if (current.phase !== "active" && current.phase !== "arming") return state();
    // Publish synchronously; escape never awaits saving, logging or remote work.
    publish("released", reason);
    try { ports.unregisterEscape(); } finally { watchdog?.release(); watchdog = undefined; }
    return state();
  }
  async function arm() {
    began = ports.now();
    current = { ...current, sessionId: randomUUID(), deadline: began + leaseMs };
    publish("arming");
    try {
      if (!Number.isFinite(leaseMs) || leaseMs < LEASE_MIN_MS || leaseMs > PRODUCTION_LEASE_MAX_MS) throw new Error("Lease out of bounds");
      if (!ports.registerEscape(() => release("emergency-exit"))) throw new Error("Escape unavailable");
      const owned = await ports.launch(() => release("watchdog-failed"), () => release("lease-limit"), current.deadline!, leaseMs);
      if (current.phase !== "arming") { owned.release(); return state(); }
      watchdog = owned;
      publish("active");
    } catch { release("arming-failed"); }
    return state();
  }
  return {
    state,
    onState(listener: (value: DemoState) => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    /** Arms the one lease, `requestedMs` long when given (see `leaseDuration`); it cannot change once armed. */
    start(requestedMs?: number): Promise<DemoState> {
      if (pending) return pending;
      // One immutable lease per restriction session; after an abnormal release, only a restart arms another (ADR 0010).
      if (current.phase !== "idle") return Promise.resolve(state());
      if (requestedMs !== undefined) { leaseMs = requestedMs; current = { ...current, leaseMs }; }
      pending = arm().finally(() => { pending = undefined; });
      return pending;
    },
    exit(sessionId: string | null) {
      if (sessionId !== current.sessionId) return state();
      return release("emergency-exit");
    },
    closeLease() { return release("lease-closed"); },
    /**
     * Returns to idle after a lease closed by a verified submission, so the next exam can arm its own lease without a
     * restart. Any other release reason keeps the restart rule; the sequence and observations carry on.
     */
    reopen(): boolean {
      if (pending || current.phase !== "released" || current.reason !== "lease-closed") return false;
      leaseMs = ports.leaseMs ?? PRODUCTION_LEASE_MAX_MS;
      current = { ...current, sessionId: null, deadline: null, leaseMs };
      publish("idle");
      return true;
    },
    observations(): readonly DemoObservation[] { return observations.map(event => ({ ...event })); },
  };
}
