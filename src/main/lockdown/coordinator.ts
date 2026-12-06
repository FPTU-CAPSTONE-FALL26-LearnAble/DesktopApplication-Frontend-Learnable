import { randomBytes, randomUUID } from "node:crypto";
import { SERVICE_GRACE_MS, type Admission, type LockdownFailure, type LockdownState, type WindowControlFailure } from "@shared/contracts/lockdown";
import type { Policy } from "@shared/contracts/preflight";
import { AdmissionRefused, type AdmissionSource, type AttemptIdentity } from "./admission-source";
import type { BlockedKind, BlockedResource, SurfaceBlockedKind } from "@shared/contracts/resources";
import type { ControlHealth } from "../surfaces/controls";
import type { ProcessSummary } from "../processes/observer";
import type { InputEvent, InputHandlers } from "../input/observer";
import { redactUrl } from "../navigation/resource-policy";
import { canonical } from "../security/canonical";
import { createTrustedClock } from "../security/trusted-time";
import type { createPreflight } from "../preflight/coordinator";
import type { createDemoRecovery } from "../demo-recovery/coordinator";
import { leaseDuration } from "../demo-recovery/lease";
import type { SecurityLoggingStatus } from "@shared/contracts/lockdown";
import type { SignInPair } from "@shared/contracts/auth";
import { isStartRefusal, startRefusalReason } from "@shared/domain/start-refusal";
import type { AuditInput, AuditSource, createAuditStore } from "../audit/store";
import { deviceProtection as t } from "@shared/strings/desktop";

/** Failure safe to return to the renderer; never carries document content. */
export class LockdownError extends Error {
  constructor(readonly code: LockdownFailure) { super(code); }
}
/** Observations a controlled demo source may raise. They are not a production command surface. */
export const securityObservations = ["forbidden-process-detected", "process-inspection-unavailable", "required-input-control-failed"] as const;
export type SecurityObservation = typeof securityObservations[number];
/**
 * `input`: the shortcut hook stopped holding. It pauses answering like a security reason but clears itself once the hook
 * is proven healthy again: losing it is the computer's doing, never the student's.
 */
type Kind = "security" | "input" | "deadline" | "submission" | "connectivity" | "sign-in";

/** Owns restrictions and checks main's own attempt reads before changing them. */
export function createLockdown(ports: {
  preflight: ReturnType<typeof createPreflight>; demo: ReturnType<typeof createDemoRecovery>;
  now(): number; monotonicNow(): number;
  acquire(onFailure: (how?: WindowControlFailure) => void, onFocus: (focused: boolean) => void, signal: AbortSignal): Promise<() => void>;
  /** Clipboard, capture and browser-surface controls for the verified policy; reversible, absent when unsupported. */
  surfaces?(policy: Policy, onFailure: (id: ControlHealth["id"]) => void): Promise<{ health: ControlHealth[]; undo(): void }>;
  /** Starts forbidden-application observation tied to the recovery lease; resolves to its release. */
  processes?(policy: Policy, report: (summary: ProcessSummary) => void, lifetimeMs: number): Promise<() => void>;
  /** Applies the ordinary app-switching shortcut controls for the lease. `applied` is false when they could not be installed. */
  input?(policy: Policy, handlers: InputHandlers, lifetimeMs: number): Promise<{ applied: boolean; stop(): void }>;
  /** Main's own authenticated attempt lookup and start for a real schedule. */
  admission?: AdmissionSource;
  /** Keeps a re-sign-in main has checked as the admitted candidate: main's sign-in session starts from it. */
  signIn?(pair: SignInPair): Promise<void>;
  /** How often main asks the backend for the admitted attempt; defaults to 10 seconds. */
  pollMs?: number;
  /** Private bounded local audit. Optional so that no logging failure or absence can affect restrictions or release. */
  audit?: Pick<ReturnType<typeof createAuditStore>, "append" | "status">;
}) {
  const idle = (): LockdownState => ({ phase: "Idle", sequence: 0, lockdownId: null, deviceChallenge: null, policyChallenge: null, examId: null, candidateId: null, policyId: null, policyVersion: null, demoDeadline: null, admission: null, canAnswer: false, reason: null, suspensions: [], detectedApplications: [], connectivity: "connected", graceEndsAt: null });
  let current: LockdownState = idle();
  function loggingStatus(): SecurityLoggingStatus | undefined {
    if (!ports.audit) return undefined;
    try { return ports.audit.status(); } catch { return current.securityLogging; }
  }
  if (ports.audit) current.securityLogging = loggingStatus();
  const suspensions = new Map<string, { kind: Kind; restored: boolean }>();
  const clock = createTrustedClock({ wallNow: () => ports.now(), monotonicNow: () => ports.monotonicNow() });
  let heldPolicy: Policy | undefined;
  let undo: (() => void) | undefined;
  let acquisition: AbortController | undefined;
  /** Cancels main's in-flight admission when the lockdown ends or the admission bound passes. */
  let admitting: AbortController | undefined;
  let verifiedReceiptId: string | undefined;
  /** Latest forbidden-application verdicts, held for the same reason. `unverifiable` only counts when the capability is required. */
  let processForbidden = false, processUnverifiable = false;
  let controls: ControlHealth[] = [];
  let entry: { id: string; pending: Promise<LockdownState> } | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  /** Runs from the last verified service contact; its expiry is the end of the reconnection window. */
  let graceTimer: ReturnType<typeof setTimeout> | undefined;
  let graceEndsAt = 0;
  /** Main's own periodic read of the admitted attempt; the only source of service contact for a schedule admission. */
  let pollTimer: ReturnType<typeof setTimeout> | undefined;
  let polling: AbortController | undefined;
  /** Serializes every attempt read so a poll and a renderer-requested reconcile never interleave. */
  let applying: Promise<unknown> = Promise.resolve();
  const listeners = new Set<(state: LockdownState) => void>();
  let began = ports.monotonicNow();
  const observations: { type: string; sequence: number; utc: number; elapsedMs: number; source: "main"; metadata?: Record<string, string> }[] = [];
  const blockedListeners = new Set<(blocked: BlockedResource) => void>();
  /** Observations made while the exam is in progress, for activity logging; never the audit's identifiers or bindings. */
  const observationListeners = new Set<(observation: { type: string; metadata?: Record<string, string> }) => void>();
  let blockedId = 0, lastBlocked = "", lastBlockedAt = -Infinity;
  const state = (): LockdownState => structuredClone(current);
  /** Observations produced by the companion are native; the independent watchdog's are its own. Everything else is main. */
  const sourceOf = (type: string): AuditSource => /^(process\.|input\.|vm\.)/.test(type) ? "native" : "main";
  function persist(input: Omit<AuditInput, "source"> & { source?: AuditSource }) {
    try {
      const a = current.admission;
      ports.audit?.append({ lockdownId: current.lockdownId, sessionId: a?.sessionId ?? null, attemptId: a?.attemptId ?? null, policyId: current.policyId, policyVersion: current.policyVersion, source: sourceOf(input.type), ...input });
      if (ports.audit) current.securityLogging = loggingStatus();
    } catch { /* Audit failure never blocks enforcement or release. */ }
  }
  function record(type: string, metadata?: Record<string, string>, source?: AuditSource) {
    persist({ type, ...(metadata && { metadata }), ...(source && { source }) });
    observations.push({ type, sequence: current.sequence, utc: ports.now(), elapsedMs: Math.max(0, ports.monotonicNow() - began), source: "main", ...(metadata && { metadata }) });
    if (observations.length > 128) observations.shift();
    if (["Admitting", "Active", "Suspended"].includes(current.phase)) {
      for (const listener of observationListeners) { try { listener({ type, ...(metadata && { metadata: { ...metadata } }) }); } catch { /* An observer cannot block enforcement. */ } }
    }
  }
  function publish(phase: LockdownState["phase"], reason: string | null = null, observation = reason ?? phase) {
    const held = phase === "Suspended" || phase === "Active" ? [...suspensions.keys()] : [];
    current = { ...current, phase, reason, canAnswer: phase === "Active", sequence: current.sequence + 1, suspensions: held };
    record(observation);
    for (const listener of listeners) { try { listener(state()); } catch { /* An observer cannot block release. */ } }
    return state();
  }
  /** Adds an independent reason to stop answering; work and the original deadline are untouched. */
  function suspend(reason: string, kind: Kind, restored = false) {
    const prior = suspensions.get(reason);
    suspensions.set(reason, { kind, restored });
    return publish("Suspended", [...suspensions.keys()][0], prior ? `${reason}:repeated` : reason);
  }
  function release(reason: string) {
    if (["Idle", "Released", "Releasing"].includes(current.phase)) return state();
    suspensions.clear();
    processForbidden = false; processUnverifiable = false;
    current.detectedApplications = [];
    publish("Releasing", reason);
    controls = [];
    clearTimeout(timer); clearTimeout(graceTimer); stopPolling();
    current = { ...current, graceEndsAt: null };
    try { admitting?.abort(); receiptRead?.abort(); acquisition?.abort(); undo?.(); } finally {
      undo = undefined;
      try {
        if (reason === "verified-submission") ports.demo.closeLease();
        else ports.demo.exit(ports.demo.state().sessionId);
      } finally { publish("Released", reason, "Released"); }
    }
    return state();
  }
  function connectivityLost() {
    if (!current.admission || !["Active", "Suspended"].includes(current.phase)) return;
    // With the sign-in refused, main's reads go unanswered for that reason alone: answering is already paused and the
    // student is told to sign in again, not that the service is out of reach. The window restarts after re-sign-in.
    if (suspensions.has("sign-in-refused")) { armGrace(); return; }
    current.connectivity = "disconnected"; current.graceEndsAt = null;
    record("connectivity.lost");
    suspend("service-disconnected", "connectivity");
  }
  /** Contact is only ever measured from main's own attempt reads. */
  function armGrace() {
    clearTimeout(graceTimer);
    graceEndsAt = ports.now() + SERVICE_GRACE_MS;
    graceTimer = setTimeout(connectivityLost, SERVICE_GRACE_MS);
  }
  /**
   * Main's own read went unanswered: answering continues, and the student is told how long the reconnection window
   * has left. It starts the notice only; ending it takes a response main itself received, or the window running out.
   */
  function connectivityInterrupted() {
    if (!current.admission || !["Active", "Suspended"].includes(current.phase) || current.connectivity !== "connected") return;
    // A refused sign-in or a submission being confirmed explains the failed read; the student is already told why.
    if (suspensions.has("sign-in-refused") || suspensions.has("submission-reconciliation")) return;
    record("connectivity.interrupted");
    current = { ...current, connectivity: "interrupted", graceEndsAt, sequence: current.sequence + 1 };
    for (const listener of listeners) { try { listener(state()); } catch { /* An observer cannot block enforcement. */ } }
  }
  function setTimers(deadline: number) {
    clearTimeout(timer);
    timer = setTimeout(() => { if (current.phase === "Active" || current.phase === "Suspended") suspend("deadline-expired", "deadline"); }, Math.max(0, Math.min(2147483647, deadline - ports.now())));
  }
  function stopPolling() { clearTimeout(pollTimer); pollTimer = undefined; polling?.abort(); polling = undefined; }
  /**
   * Main asks the backend for the admitted attempt on a fixed cadence. A response main itself received is service
   * contact; a failure is not: it starts the interruption notice, and the 30-second window then runs out on its own.
   * The renderer plays no part.
   */
  function startPolling() {
    stopPolling();
    const controller = polling = new AbortController();
    const next = () => {
      pollTimer = setTimeout(async () => {
        if (controller.signal.aborted) return;
        // Read each tick: an extension replaces the held admission, and a poll bound to the old one would never run again.
        const admission = current.admission;
        try { if (admission) await reconcile(admission, controller.signal); }
        catch (error) {
          // No contact: the reconnection window keeps running. A read refused for the lockdown's own state is no outage.
          if (!controller.signal.aborted && !(error instanceof LockdownError && error.code === "invalid-state")) connectivityInterrupted();
        }
        if (!controller.signal.aborted) next();
      }, ports.pollMs ?? 10_000);
    };
    next();
  }
  /** Reads the attempt in main and applies it. Runs one at a time. */
  function reconcile(admission: Admission, signal?: AbortSignal): Promise<LockdownState> {
    const run = async () => {
      if (!ports.admission || current.admission !== admission || !["Active", "Suspended"].includes(current.phase)) throw new LockdownError("invalid-state");
      const attempt = await ports.admission.attempt(admission.scheduleId, signal);
      if (current.admission !== admission || !["Active", "Suspended"].includes(current.phase)) throw new LockdownError("invalid-state");
      return applyAttempt(admission, attempt);
    };
    const result = applying.then(run, run);
    applying = result.catch(() => undefined);
    return result;
  }
  /**
   * Applies an attempt main itself just read. Only the admitted schedule, enrollment and attempt count; a later deadline
   * is an examiner extension, an earlier one or stale service time is refused and is not service contact. It clears only
   * the connectivity (and an extended deadline) reason; security reasons are never cleared here.
   */
  async function applyAttempt(admission: Admission, attempt: AttemptIdentity): Promise<LockdownState> {
    if (attempt.scheduleId !== admission.scheduleId || attempt.enrollmentId !== admission.enrollmentId || attempt.attemptId !== admission.attemptId || attempt.deadline < admission.deadline) {
      record("attempt.reconcile-rejected");
      throw new LockdownError("wrong-binding");
    }
    if (!clock.anchor(attempt.serverTime)) { record("attempt.reconcile-rejected"); throw new LockdownError("expired"); }
    if (attempt.status === "Cancelled") return release("attempt-cancelled");
    if (attempt.status === "Submitted") {
      if (suspensions.has("submission-reconciliation")) return state();
      clearTimeout(graceTimer); suspensions.delete("service-disconnected");
      current = { ...current, connectivity: "connected", graceEndsAt: null };
      return suspend("submission-reconciliation", "submission");
    }
    // Time is only ever granted by an active attempt that still has time on the service's own clock.
    const extended = attempt.deadline > admission.deadline && attempt.serverTime < attempt.deadline;
    const reconnecting = suspensions.has("service-disconnected");
    // Readiness is rechecked before service loss is forgiven; nothing is cleared for an unready device.
    if (reconnecting && (!heldPolicy || !(await ports.preflight.recheck(heldPolicy)))) {
      record("connectivity.restore-blocked-not-ready");
      return state();
    }
    if (current.admission !== admission || !["Active", "Suspended"].includes(current.phase) || suspensions.has("submission-reconciliation")) return state();
    if (extended) {
      current.admission = { ...admission, deadline: attempt.deadline };
      setTimers(attempt.deadline);
      suspensions.delete("deadline-expired");
      record("deadline-extended");
    }
    armGrace();
    const wasLost = reconnecting || current.connectivity !== "connected";
    suspensions.delete("service-disconnected");
    current = { ...current, connectivity: "connected", graceEndsAt: null };
    if (!extended && !wasLost) return state();
    if (wasLost) record("connectivity.restored");
    if (!suspensions.size) return publish("Active", null, extended ? "deadline-extended" : "resumed:connectivity");
    return publish("Suspended", [...suspensions.keys()][0], extended ? "deadline-extended" : "connectivity-cleared");
  }
  /**
   * A lockdown released by a verified submission ended normally: there is nothing to re-read or recover, so the next
   * exam may start without a restart. Every other release keeps the restart rule (ADR 0010). The released state stays
   * readable until the next schedule is prepared or entered, so the result screen and repeated confirmation still see it.
   * The trusted clock is kept: its floor still guards the next attempt against service time moving backwards.
   */
  function reopenAfterSubmission(): boolean {
    if (current.phase !== "Released" || current.reason !== "verified-submission" || !verifiedReceiptId) return false;
    if (!ports.demo.reopen()) return false;
    entry = undefined; confirming = undefined; heldPolicy = undefined; verifiedReceiptId = undefined;
    current = { ...idle(), sequence: current.sequence, ...(ports.audit && { securityLogging: loggingStatus() }) };
    publish("Idle", null, "reopened-after-submission");
    return true;
  }
  ports.demo.onState(value => {
    // Recovery lifecycle, attributed to the watchdog only when it is what ended the lease.
    persist({ type: `recovery.${value.phase}`, source: value.reason === "watchdog-failed" ? "watchdog" : "main", metadata: { ...(value.reason && { reason: value.reason }) } });
    if (value.phase === "released") release(value.reason ?? "recovery"); });
  async function arm(preflightId: string) {
    began = ports.monotonicNow();
    // An accepted receipt belongs to one lockdown; a later entry starts clean.
    verifiedReceiptId = undefined;
    publish("Pre-flight");
    try {
      const checked = await ports.preflight.requestEntry(preflightId);
      if (current.phase !== "Pre-flight") return state();
      if (!checked.eligible) throw new Error("Readiness unavailable");
      const policy = checked.preflight.policy;
      heldPolicy = policy;
      current = { ...current, lockdownId: randomUUID(), deviceChallenge: randomBytes(32).toString("hex"), policyChallenge: policy.challenge, examId: policy.scheduleId, candidateId: policy.candidateId, policyId: policy.policyId, policyVersion: policy.version };
      publish("Arming");
      // The lease runs to the shift end plus a margin: the service never sets a deadline past the shift end.
      const recovery = await ports.demo.start(leaseDuration({ now: ports.now(), windowEnd: policy.windowEndsAt }));
      if (current.phase !== "Arming") return state();
      if (recovery.phase !== "active") throw new Error("Recovery unavailable");
      current.demoDeadline = recovery.deadline;
      acquisition = new AbortController();
      const acquired = await ports.acquire(how => {
        if (how && ["Active", "Suspended"].includes(current.phase)) record(`window.${how}`);
        if (current.phase === "Active" || current.phase === "Suspended") suspend("required-window-control-failed", "security");
        else release("required-window-control-failed");
      }, focused => {
        if (["Active", "Suspended", "Admitting"].includes(current.phase)) publish(current.phase, current.reason, focused ? "focus-restored" : "focus-lost-observation");
      }, acquisition.signal);
      if (current.phase !== "Arming") { acquired(); return state(); }
      undo = acquired;
      if (ports.surfaces) {
        const applied = await ports.surfaces(policy, id => {
          record("control.failed", { id });
          if (current.phase === "Active" || current.phase === "Suspended") suspend("required-surface-control-failed", "security");
          else if (current.phase === "Arming" || current.phase === "Admitting") release("required-surface-control-failed");
        });
        if (current.phase !== "Arming") { applied.undo(); return state(); }
        const prior = undo;
        undo = () => { try { applied.undo(); } catch { /* Surface cleanup cannot block window-control release or recovery. */ } finally { prior?.(); } };
        controls = applied.health;
        for (const c of controls) record("control.status", { id: c.id, status: c.status, required: String(c.required) });
        if (controls.some(c => c.required && c.status === "failed")) throw new Error("Required control unavailable");
      }
      if (ports.processes) {
        const stop = await ports.processes(policy, summary => observeProcesses(summary), Math.max(1000, (current.demoDeadline ?? 0) - ports.monotonicNow()));
        const prior = undo;
        // The companion lives and dies with the restriction lease; its release cannot block the remaining cleanup.
        undo = () => { try { stop(); } catch { /* Companion release is best effort. */ } finally { prior?.(); } };
        if (current.phase !== "Arming") { undo(); undo = undefined; return state(); }
      }
      if (ports.input) {
        const requiredInput = policy.capabilities.some(c => c.id === "input-restrictions" && c.required);
        const result = await ports.input(policy, {
          failed: () => {
            record("control.failed", { id: "input-restrictions" });
            if (!requiredInput) return;
            if (current.phase === "Active" || current.phase === "Suspended") suspend("required-input-control-failed", "input");
            else if (current.phase === "Arming" || current.phase === "Admitting") release("required-input-control-failed");
          },
          restored: () => { if (["Active", "Suspended"].includes(current.phase)) observeSecurity("required-input-control-failed", false); },
          blocked: event => observeInput(event),
        }, Math.max(1000, (current.demoDeadline ?? 0) - ports.monotonicNow()));
        const prior = undo;
        // The hook lives and dies with the restriction lease; its release cannot block the remaining cleanup.
        undo = () => { try { result.stop(); } catch { /* Hook release is best effort and repeatable. */ } finally { prior?.(); } };
        if (current.phase !== "Arming") { undo(); undo = undefined; return state(); }
        controls = [...controls, { id: "input-restrictions", required: requiredInput, status: result.applied ? "applied" : "failed", detail: result.applied ? t.input.applied : t.input.notApplied }];
        record("control.status", { id: "input-restrictions", status: result.applied ? "applied" : "failed", required: String(requiredInput) });
        if (!result.applied && requiredInput) throw new Error("Required shortcut control unavailable");
      }
      // Readiness can change while recovery and window controls were acquired; it is re-observed immediately before admission.
      if (!(await ports.preflight.recheck(policy))) throw new Error("Readiness changed while arming");
      if (current.phase !== "Arming") return state();
      if (ports.now() >= policy.expiresAt || ports.demo.state().phase !== "active") throw new Error("Arming expired");
      // A renderer or service that never finishes cannot hold the window indefinitely.
      admitting = new AbortController();
      const bound = admitting;
      timer = setTimeout(() => { bound.abort(); release("admission-timeout"); }, 15000);
      publish("Admitting");
      // A real schedule is admitted by main alone; the renderer only asks to enter and receives the resulting state.
      return await admitSchedule(policy, bound.signal);
    } catch { return release("entry-failed"); }
  }
  /** Main's admission: it looks up or starts the attempt itself and builds the record. Anything unconfirmed rolls the controls back. */
  async function admitSchedule(policy: Policy, signal: AbortSignal) {
    try {
      if (!ports.admission) throw new Error("Admission unavailable");
      const attempt = await ports.admission.admit(policy.scheduleId, signal);
      if (current.phase !== "Admitting") return state();
      const now = ports.now();
      if (attempt.scheduleId !== policy.scheduleId || attempt.enrollmentId !== policy.enrollmentId || attempt.candidateId !== policy.candidateId
        || (attempt.status !== "Submitted" && (attempt.deadline <= attempt.serverTime || attempt.deadline <= now))) throw new Error("Admission does not match the reviewed schedule");
      const admission: Admission = {
        schemaVersion: 2, purpose: "exam-admission", examId: attempt.scheduleId, sessionId: attempt.attemptId, scheduleId: attempt.scheduleId, enrollmentId: attempt.enrollmentId,
        candidateId: attempt.candidateId, attemptId: attempt.attemptId, lockdownId: current.lockdownId!, deviceChallenge: current.deviceChallenge!, policyChallenge: policy.challenge,
        policyId: policy.policyId, policyVersion: policy.version, issuedAt: now, expiresAt: Math.max(attempt.deadline, now + 1), serverTime: attempt.serverTime, deadline: attempt.deadline,
        ...(attempt.status === "Submitted" && { status: "Submitted" as const }),
      };
      return completeAdmission(admission);
    } catch (error) {
      // A definitive refusal is not an unconfirmed admission; only an unclear outcome asks to reconcile the same attempt.
      // A typed start refusal is released under its own reason so the exam window can tell the student what to do.
      const refusal = error instanceof AdmissionRefused && isStartRefusal(error.reason) ? startRefusalReason(error.reason) : null;
      const refused = error instanceof AdmissionRefused && ["ineligible", "unauthorized", "mismatch"].includes(error.reason);
      return current.phase === "Admitting" ? release(refusal ?? (refused ? "admission-refused" : "admission-unconfirmed-reconcile-required")) : state();
    }
  }
  /** Tail of admission once main has built and checked the record. */
  function completeAdmission(evidence: Admission) {
    if (current.admission && canonical(current.admission) !== canonical(evidence)) throw new Error("Attempt cannot be replaced");
    current.admission = evidence;
    clearTimeout(timer);
    // Service time starts the monotonic anchor that later attempt reads must not move backwards.
    if (!clock.anchor(evidence.serverTime)) throw new Error("Service time moved backwards");
    if (evidence.status === "Submitted") return suspend("submission-reconciliation", "submission");
    setTimers(evidence.deadline);
    // The window runs from the last verified contact: main's own attempt read.
    armGrace();
    startPolling();
    if (processForbidden) suspend("forbidden-process-detected", "security");
    if (processUnverifiable) suspend("process-inspection-unavailable", "security");
    if (suspensions.size) return publish("Suspended", [...suspensions.keys()][0], "admitted-suspended");
    return publish("Active");
  }
  let confirming: Promise<LockdownState> | undefined;
  /** Cancels main's in-flight receipt read when the lockdown ends, so a hung read never outlives release. */
  let receiptRead: AbortController | undefined;
  async function readReceipt(requested: Admission): Promise<LockdownState> {
    const reading = new AbortController();
    receiptRead = reading;
    const lockdownId = current.lockdownId;
    let read;
    try { read = await ports.admission!.receipt(requested.scheduleId, reading.signal); } finally { if (receiptRead === reading) receiptRead = undefined; }
    // Release or another lockdown while the read was in flight: the outcome already recorded stands. An extension that
    // landed meanwhile only replaces the held admission's deadline, so the receipt is judged against the held one.
    const admission = current.admission;
    if (!admission || current.lockdownId !== lockdownId || admission.attemptId !== requested.attemptId || !["Active", "Suspended"].includes(current.phase)) return state();
    const receipt = read.receipt;
    const deadline = receipt ? Date.parse(receipt.deadlineAt) : NaN, submittedAt = receipt ? Date.parse(receipt.submittedAt) : NaN, finalizedAt = receipt ? Date.parse(receipt.finalizedAt) : NaN;
    if (read.status !== "Submitted" || !receipt) { record("submission.unfinished"); throw new LockdownError("invalid-state"); }
    if (read.scheduleId !== admission.scheduleId || read.enrollmentId !== admission.enrollmentId || read.candidateId !== admission.candidateId
      || read.attemptId !== admission.attemptId || receipt.attemptId !== admission.attemptId || receipt.status !== "Submitted"
      || deadline !== read.deadline || !(deadline >= admission.deadline) || !(submittedAt <= finalizedAt)
      || (receipt.reason === "Deadline" ? submittedAt !== deadline : !(submittedAt <= deadline))) {
      record("submission.rejected");
      throw new LockdownError("wrong-binding");
    }
    if (verifiedReceiptId && verifiedReceiptId !== receipt.receiptId) { record("submission.rejected"); throw new LockdownError("wrong-binding"); }
    verifiedReceiptId = receipt.receiptId;
    record("submission.receipt-verified", { reason: receipt.reason });
    return release("verified-submission");
  }
  function blockedAction(kind: SurfaceBlockedKind, count?: number) {
    if (!["Arming", "Admitting", "Active", "Suspended"].includes(current.phase)) return;
    const at = ports.monotonicNow();
    if (kind === lastBlocked && at - lastBlockedAt < 1000) return;
    lastBlocked = kind; lastBlockedAt = at;
    record("surface.blocked", { kind, ...(count && { count: String(count) }) });
    const blocked = { id: ++blockedId, kind, label: "" };
    for (const listener of blockedListeners) { try { listener(blocked); } catch { /* A UI observer cannot block enforcement. */ } }
  }
  /** Suppression is reported only when the companion confirmed it; deliberately permitted shortcuts are observations only. */
  function observeInput(event: InputEvent) {
    if (event.disposition === "observed") { if (["Arming", "Admitting", "Active", "Suspended"].includes(current.phase)) record("input.observed", { kind: event.kind, count: String(event.count) }); return; }
    blockedAction(event.kind, event.count);
  }
  function observeSecurity(observation: SecurityObservation, present: boolean) {
    if (!securityObservations.includes(observation) || !["Active", "Suspended"].includes(current.phase)) return state();
    const input = observation === "required-input-control-failed";
    if (present) return suspend(observation, input ? "input" : "security");
    const held = suspensions.get(observation);
    if (input) {
      if (!held) return state();
      suspensions.delete(observation);
      record(`${observation}:restored`);
      return suspensions.size ? publish("Suspended", [...suspensions.keys()][0], "input-control-cleared") : publish("Active", null, "resumed:input-control");
    }
    if (!held || held.restored) return state();
    suspensions.set(observation, { ...held, restored: true });
    return publish(current.phase, current.reason, `${observation}:restored`);
  }
  function observeProcesses(summary: ProcessSummary) {
    if (!["Arming", "Admitting", "Active", "Suspended"].includes(current.phase)) return state();
    const required = heldPolicy?.capabilities.some(c => c.id === "forbidden-applications" && c.required) === true;
    processForbidden = summary.verdict === "forbidden";
    processUnverifiable = required && (summary.verdict === "uncertain" || summary.verdict === "failed");
    if (summary.verdict === "forbidden" || summary.verdict === "compliant") current.detectedApplications = [...summary.applications];
    record("process.changed", { verdict: summary.verdict, count: String(summary.applications.length), ...(summary.applications.length && { applications: summary.applications.join(",") }) });
    if (summary.verdict === "forbidden") { observeSecurity("process-inspection-unavailable", false); return observeSecurity("forbidden-process-detected", true); }
    if (summary.verdict === "compliant") { observeSecurity("process-inspection-unavailable", false); return observeSecurity("forbidden-process-detected", false); }
    // An unverified or failed inspection leaves a verified match in place and only stops a required capability.
    return processUnverifiable ? observeSecurity("process-inspection-unavailable", true) : state();
  }
  return {
    state,
    onState(listener: (state: LockdownState) => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    /** Each observation recorded while the exam is in progress (Admitting, Active, Suspended). */
    onObservation(listener: (observation: { type: string; metadata?: Record<string, string> }) => void) {
      observationListeners.add(listener); return () => { observationListeners.delete(listener); };
    },
    observations: () => observations.map(o => ({ ...o, ...(o.metadata && { metadata: { ...o.metadata } }) })),
    /** Verified navigation rules, locked for the whole restriction session; undefined when unrestricted. */
    navigation() {
      return heldPolicy && ["Arming", "Admitting", "Active", "Suspended", "Releasing"].includes(current.phase) ? heldPolicy.navigation : undefined;
    },
    /** Verified clipboard accommodation, locked for the restriction session; undefined when unrestricted. */
    clipboard() {
      return heldPolicy && ["Arming", "Admitting", "Active", "Suspended", "Releasing"].includes(current.phase) ? heldPolicy.clipboard : undefined;
    },
    /** Main-only: records a confirmed block with a redacted URL and tells subscribed UI. Repeats within a second are coalesced. */
    blocked(kind: BlockedKind, url: string) {
      if (!heldPolicy || !["Arming", "Admitting", "Active", "Suspended", "Releasing"].includes(current.phase)) return;
      const label = redactUrl(url), key = `${kind} ${label}`, at = ports.monotonicNow();
      if (key === lastBlocked && at - lastBlockedAt < 1000) return;
      lastBlocked = key; lastBlockedAt = at;
      record("navigation.blocked", { kind, label });
      const blocked = { id: ++blockedId, kind, label };
      for (const listener of blockedListeners) { try { listener(blocked); } catch { /* A UI observer cannot block enforcement. */ } }
    },
    /** Main-only: a restricted app action (clipboard, print, inspection) was refused. Carries no content. */
    blockedAction,
    /** Runtime health of the clipboard, capture and browser-surface controls applied at arming. */
    controlHealth: () => controls.map(c => ({ ...c })),
    onBlocked(listener: (blocked: BlockedResource) => void) { blockedListeners.add(listener); return () => { blockedListeners.delete(listener); }; },
    reopenAfterSubmission,
    requestEntry(preflightId: string) {
      if (entry && entry.id !== preflightId) reopenAfterSubmission();
      if (entry) {
        if (entry.id !== preflightId) throw new Error("Existing lockdown must be recovered");
        return entry.pending.then(() => state());
      }
      if (current.phase !== "Idle") throw new Error("Invalid transition");
      const pending = arm(preflightId);
      entry = { id: preflightId, pending };
      return pending;
    },
    /**
     * Releases a schedule admission once main itself reads a finished attempt whose persisted receipt matches the admitted
     * schedule, enrollment, candidate and attempt. The receipt is unsigned: its authority is the authenticated HTTPS
     * read (ADR 0008). It never submits and never touches the answer journal; the renderer supplies only the request.
     */
    async confirmSubmission(lockdownId: string) {
      const admission = current.admission;
      if (!admission || !ports.admission || lockdownId !== current.lockdownId) throw new LockdownError("invalid-state");
      // Repeated release (including after the lockdown ended this way) is answered from what is already recorded.
      if (verifiedReceiptId && current.reason === "verified-submission") return state();
      if (!["Active", "Suspended"].includes(current.phase)) throw new LockdownError("invalid-state");
      confirming ??= readReceipt(admission).finally(() => { confirming = undefined; });
      return confirming;
    },
    /**
     * Main re-reads the admitted attempt itself. Only the same schedule, enrollment and attempt is accepted; a later
     * deadline is an examiner extension, an earlier one is refused. The renderer supplies nothing but the request.
     */
    async reconcileAttempt(lockdownId: string) {
      const admission = current.admission;
      if (!admission || !ports.admission || lockdownId !== current.lockdownId || !["Active", "Suspended"].includes(current.phase)) throw new LockdownError("invalid-state");
      return reconcile(admission);
    },
    /** Main-only entry for controlled demo observations; there is no renderer or IPC route to it. */
    observe: observeSecurity,
    /** Main-only: acts on a forbidden-application assessment from the companion; there is no renderer or IPC route to it. */
    observeProcesses,
    /**
     * Main-only: the exam service refused to renew the sign-in. During an admitted attempt this pauses answering for a
     * re-sign-in inside the lockdown and says the attempt holds the sign-in; it never releases, creates or submits
     * anything. Outside an attempt nothing holds it, and the session ends as usual.
     */
    holdRefusedSignIn(): boolean {
      if (!current.admission || !["Active", "Suspended"].includes(current.phase)) return false;
      if (!suspensions.has("sign-in-refused")) suspend("sign-in-refused", "sign-in");
      return true;
    },
    /**
     * Keeps a fresh sign-in offered while the sign-in is refused, only when the exam service says it signs in as the
     * admitted candidate with no password change pending. Clears that reason alone and re-reads the same attempt; the
     * attempt identity and deadline are untouched. Anything else leaves the prompt and the held session as they are.
     */
    async resumeSignIn(lockdownId: string, pair: SignInPair) {
      const admission = current.admission;
      const held = () => lockdownId === current.lockdownId && suspensions.has("sign-in-refused") && ["Active", "Suspended"].includes(current.phase)
        && current.admission?.attemptId === admission?.attemptId;
      if (!admission || !ports.admission || !ports.signIn || !held()) throw new LockdownError("invalid-state");
      let who;
      try { who = await ports.admission.identify(pair.accessToken); }
      catch (error) {
        if (error instanceof AdmissionRefused && error.reason === "unauthorized") { record("sign-in.rejected", { reason: "not-accepted" }); throw new LockdownError("not-accepted"); }
        throw error;
      }
      if (who.candidateId.toLowerCase() !== admission.candidateId.toLowerCase()) { record("sign-in.rejected", { reason: "other-account" }); throw new LockdownError("other-account"); }
      if (who.mustChangePassword) { record("sign-in.rejected", { reason: "password-change-required" }); throw new LockdownError("password-change-required"); }
      if (!held()) throw new LockdownError("invalid-state");
      await ports.signIn(pair);
      if (!held()) throw new LockdownError("invalid-state");
      suspensions.delete("sign-in-refused");
      const resumed = suspensions.size ? publish("Suspended", [...suspensions.keys()][0], "sign-in-restored") : publish("Active", null, "sign-in-restored");
      // The same attempt is read again with the new sign-in; it counts as contact and applies an extension as usual.
      if (current.admission) void reconcile(current.admission).catch(() => { /* The next poll reads it again. */ });
      return resumed;
    },
    emergencyExit(lockdownId: string) {
      if (lockdownId !== current.lockdownId) throw new Error("Invalid session");
      return release("emergency-exit");
    },
  };
}
