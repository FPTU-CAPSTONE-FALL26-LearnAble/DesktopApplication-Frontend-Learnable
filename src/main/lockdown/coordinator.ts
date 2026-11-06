import { randomBytes, randomUUID } from "node:crypto";
import { admissionSchema, type LockdownState } from "@shared/contracts/lockdown";
import { canonical, verifySignedDocument } from "../security/signed-document";
import type { createPreflight } from "../preflight/coordinator";
import type { createDemoRecovery } from "../demo-recovery/coordinator";

/** Owns controls and signed admission, never answers, submission intent or receipts. */
export function createLockdown(ports: {
  preflight: ReturnType<typeof createPreflight>; demo: ReturnType<typeof createDemoRecovery>;
  keys: Readonly<Record<string, string>>; now(): number; monotonicNow(): number;
  acquire(onFailure: () => void, onFocus: (focused: boolean) => void, signal: AbortSignal): Promise<() => void>;
}) {
  let current: LockdownState = { phase: "Idle", sequence: 0, lockdownId: null, deviceChallenge: null, policyChallenge: null, examId: null, candidateId: null, policyId: null, policyVersion: null, demoDeadline: null, admission: null, canAnswer: false, reason: null };
  let undo: (() => void) | undefined;
  let acquisition: AbortController | undefined;
  let policyExpiresAt = 0;
  let entry: { id: string; pending: Promise<LockdownState> } | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const listeners = new Set<(state: LockdownState) => void>();
  let began = ports.monotonicNow();
  const observations: { type: string; sequence: number; utc: number; elapsedMs: number; source: "main" }[] = [];
  const state = (): LockdownState => structuredClone(current);
  function publish(phase: LockdownState["phase"], reason: string | null = null, observation = reason ?? phase) {
    current = { ...current, phase, reason, canAnswer: phase === "Active", sequence: current.sequence + 1 };
    observations.push({ type: observation, sequence: current.sequence, utc: ports.now(), elapsedMs: Math.max(0, ports.monotonicNow() - began), source: "main" });
    if (observations.length > 128) observations.shift();
    for (const listener of listeners) { try { listener(state()); } catch { /* An observer cannot block release. */ } }
    return state();
  }
  function release(reason: string) {
    if (["Idle", "Released", "Releasing"].includes(current.phase)) return state();
    publish("Releasing", reason);
    clearTimeout(timer);
    try { acquisition?.abort(); undo?.(); } finally {
      undo = undefined;
      ports.demo.exit(ports.demo.state().sessionId);
      publish("Released", reason);
    }
    return state();
  }
  ports.demo.onState(value => { if (value.phase === "released") release(value.reason ?? "recovery"); });
  async function arm(preflightId: string) {
    began = ports.monotonicNow();
    publish("Pre-flight");
    try {
      const checked = await ports.preflight.requestEntry(preflightId);
      if (current.phase !== "Pre-flight") return state();
      if (!checked.eligible || checked.preflight.policy.profile !== "demo") throw new Error("Readiness or supported recovery unavailable");
      const policy = checked.preflight.policy;
      policyExpiresAt = policy.expiresAt;
      current = { ...current, lockdownId: randomUUID(), deviceChallenge: randomBytes(32).toString("hex"), policyChallenge: policy.challenge, examId: policy.examId, candidateId: policy.candidateId, policyId: policy.policyId, policyVersion: policy.version };
      publish("Arming");
      const recovery = await ports.demo.start();
      if (current.phase !== "Arming") return state();
      if (recovery.phase !== "active") throw new Error("Recovery unavailable");
      current.demoDeadline = recovery.deadline;
      acquisition = new AbortController();
      const acquired = await ports.acquire(() => {
        if (current.phase === "Active") publish("Suspended", "required-window-control-failed");
        else if (current.phase !== "Suspended") release("required-window-control-failed");
      }, focused => {
        if (["Active", "Suspended", "Admitting"].includes(current.phase)) publish(current.phase, current.reason, focused ? "focus-restored" : "focus-lost-observation");
      }, acquisition.signal);
      if (current.phase !== "Arming") { acquired(); return state(); }
      undo = acquired;
      if (ports.now() >= policy.expiresAt || ports.demo.state().phase !== "active") throw new Error("Arming expired");
      // A renderer or service that never finishes cannot hold the window indefinitely.
      timer = setTimeout(() => release("admission-timeout"), 15000);
      return publish("Admitting");
    } catch { return release("entry-failed"); }
  }
  return {
    state,
    onState(listener: (state: LockdownState) => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    observations: () => observations.map(o => ({ ...o })),
    requestEntry(preflightId: string) {
      if (entry) {
        if (entry.id !== preflightId) throw new Error("Existing lockdown must be recovered");
        return entry.pending.then(() => state());
      }
      if (current.phase !== "Idle") throw new Error("Invalid transition");
      const pending = arm(preflightId);
      entry = { id: preflightId, pending };
      return pending;
    },
    presentAdmission(lockdownId: string, input: unknown) {
      if (lockdownId !== current.lockdownId || !["Admitting", "Active"].includes(current.phase)) throw new Error("Invalid admission transition");
      try {
        const evidence = verifySignedDocument(input, ports.keys, "exam-admission", admissionSchema);
        const now = ports.now();
        if (evidence.policyChallenge !== current.policyChallenge) throw new Error("Wrong service policy challenge");
        if (current.phase === "Admitting" && now >= policyExpiresAt) throw new Error("Policy expired before admission");
        if (evidence.examId !== current.examId || evidence.candidateId !== current.candidateId || evidence.policyId !== current.policyId || evidence.policyVersion !== current.policyVersion || evidence.lockdownId !== lockdownId || evidence.deviceChallenge !== current.deviceChallenge || evidence.issuedAt > now || evidence.expiresAt <= now || evidence.expiresAt <= evidence.issuedAt || evidence.expiresAt - evidence.issuedAt > 120000 || evidence.serverTime < evidence.issuedAt || evidence.serverTime > evidence.expiresAt || evidence.deadline <= evidence.serverTime || evidence.deadline <= now) throw new Error("Invalid evidence binding or time");
        if (current.admission && canonical(current.admission) !== canonical(evidence)) throw new Error("Attempt cannot be replaced");
        current.admission = evidence;
        clearTimeout(timer);
        timer = setTimeout(() => { if (current.phase === "Active") publish("Suspended", "deadline-expired"); }, Math.min(2147483647, evidence.deadline - now));
        return publish("Active");
      } catch {
        // Invalid evidence never authorizes answering or leaves pre-admission controls held.
        if (current.phase === "Admitting") release("admission-rejected");
        throw new Error("Admission rejected");
      }
    },
    admissionFailed(lockdownId: string) {
      if (lockdownId !== current.lockdownId || current.phase !== "Admitting") throw new Error("Invalid failure transition");
      return release("admission-unconfirmed-reconcile-required");
    },
    emergencyExit(lockdownId: string) {
      if (lockdownId !== current.lockdownId) throw new Error("Invalid session");
      return release("emergency-exit");
    },
  };
}
