import { readFileSync } from "node:fs";
import { randomUUID, sign } from "node:crypto";
import { vi } from "vitest";
import type { BrowserWindow, IpcMainInvokeEvent } from "electron";
import { capabilities, PREFLIGHT_IPC, type Capability, type Observation } from "@shared/contracts/preflight";
import { LOCKDOWN_IPC, type LockdownResult, type LockdownState } from "@shared/contracts/lockdown";
import { createPreflight } from "../preflight/coordinator";
import { registerPreflightHandlers } from "../preflight/ipc";
import { createDemoRecovery } from "../demo-recovery/coordinator";
import { createProcessObserver, type ProcessSource } from "../processes/observer";
import { createVmObserver, type VmSource } from "../vm/observer";
import { createInputObserver, type InputSource } from "../input/observer";
import { createLockdown } from "./coordinator";
import { registerLockdownHandlers } from "./ipc";
import type { AdmissionSource } from "./admission-source";
import type { ScheduleIdentity } from "../preflight/schedule-source";

export const keys = { test: readFileSync("src/main/test-keys/policy.public.pem", "utf8") };
export const privateKey = readFileSync("src/main/test-keys/policy.private.pem", "utf8");
export function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object") return `{${Object.keys(value).sort().map(k => `${JSON.stringify(k)}:${canonical((value as Record<string, unknown>)[k])}`).join(",")}}`;
  return JSON.stringify(value);
}
export function signed(value: unknown, purpose: string, keyId = "test", key = privateKey) {
  const payload = canonical(value);
  return { keyId, payload, signature: sign(null, Buffer.from(`LearnAble/${purpose}/v1\n${keyId}\n${payload}`), key).toString("base64") };
}
/** Real lockdown, preflight and demo coordinators behind the registered IPC handlers; only OS controls are faked. */
export async function createBridge(handlers: Map<string, (e: IpcMainInvokeEvent, ...args: unknown[]) => unknown>, options: { acquireFails?: boolean; recoveryFails?: boolean; rendererUrl?: string; navigation?: Record<string, string[]>; staffKeys?: Record<string, string>; required?: Capability[]; observe?: () => Promise<Partial<Record<Capability, Observation>>>; surfaces?: Parameters<typeof createLockdown>[0]["surfaces"]; clipboard?: Record<string, unknown>; forbiddenApplications?: string[]; approvedAssistiveTools?: string[]; processes?: ProcessSource; vm?: VmSource; input?: InputSource; audit?: Parameters<typeof createLockdown>[0]["audit"]; upload?: Parameters<typeof createLockdown>[0]["upload"]; profile?: "demo" | "student-owned"; schedule?: { identity: ScheduleIdentity; admission: AdmissionSource }; signIn?: Parameters<typeof createLockdown>[0]["signIn"] } = {}) {
  const scope = { examId: "exam-1", candidateId: "student-1" };
  const policy = { ...scope, schemaVersion: 1, purpose: "exam-policy", policyId: "policy-1", version: 1, issuedAt: 1000, expiresAt: 61000, challenge: "a".repeat(64), profile: options.profile ?? "demo", navigation: { app: [], resources: [], api: [], media: [], authentication: [], ...options.navigation }, capabilities: capabilities.map(id => ({ id, required: options.required?.includes(id) ?? false })), forbiddenApplications: options.forbiddenApplications ?? [], approvedAssistiveTools: options.approvedAssistiveTools ?? ["nvda.exe"], clipboard: { clearOnEntry: false, allowCopy: true, allowPaste: true, accommodation: "", ...options.clipboard }, exit: { staffAuthorizationRequired: true, emergencyDemoExit: true, maxDemoSeconds: 300 } };
  let now = 1000, wallSkew = 0, restricted = false, observed: Partial<Record<Capability, Observation>> = {};
  /** What the independent watchdog would report; lets a test drive its release paths. */
  const watchdog = { failed: () => {}, expired: () => {} };
  const demo = createDemoRecovery({ now: () => now, registerEscape: () => !options.recoveryFails, unregisterEscape() {}, launch: async (failed, expired) => { watchdog.failed = failed; watchdog.expired = expired; return { release() {} }; } });
  const processes = options.processes && createProcessObserver(options.processes, { pollMs: 5 });
  const input = options.input && createInputObserver(options.input, { pollMs: 5 });
  const vm = options.vm && createVmObserver(options.vm);
  const base = options.observe ?? (async () => observed);
  const preflight = createPreflight({ keys, now: () => now + wallSkew, ...(options.schedule && { schedule: { read: async () => options.schedule!.identity }, scheduleProfile: options.profile ?? "demo" }), observe: async p => ({ ...await base(), ...(processes && { "forbidden-applications": (await processes.assess(p)).observation }), ...(vm && { "vm-detection": (await vm.assess()).observation }), ...(input && { "input-restrictions": (await input.assess()).observation }) }) });
  const signals = { fail: () => {}, focus: (_focused: boolean) => {} };
  const lockdown = createLockdown({ admission: options.schedule?.admission, signIn: options.signIn, audit: options.audit, upload: options.upload, preflight, demo, keys, staffKeys: options.staffKeys, now: () => now + wallSkew, monotonicNow: () => now, surfaces: options.surfaces, processes: processes && ((p, report, lifetimeMs) => processes.start(p, report, lifetimeMs)), input: input && ((_p, handlers, lifetimeMs) => input.start(handlers, lifetimeMs)), acquire: async (failed, focused) => { if (options.acquireFails) throw new Error("Window acquisition failed"); signals.fail = failed; signals.focus = focused; restricted = true; return () => { restricted = false; }; } });
  const rendererUrl = options.rendererUrl ?? "file:///app/index.html";
  const frame = { url: `${rendererUrl}#/exam`, send: vi.fn() };
  const contents = { mainFrame: frame, send: vi.fn(), isDestroyed: () => false };
  const event = { sender: contents, senderFrame: frame } as unknown as IpcMainInvokeEvent;
  const window = { isDestroyed: () => false, webContents: contents } as unknown as BrowserWindow;
  registerPreflightHandlers(preflight, () => window, rendererUrl, () => lockdown.state().phase === "Idle");
  registerLockdownHandlers(lockdown, () => window, rendererUrl);
  const invoke = async (channel: string, ...args: unknown[]) => handlers.get(channel)!(event, ...args);
  const reviewed = options.schedule && await invoke(PREFLIGHT_IPC.prepareSchedule, { scheduleId: options.schedule.identity.scheduleId }) as { ok: boolean; preflight: { preflightId: string } };
  const prepared = reviewed ? reviewed.preflight : await invoke(PREFLIGHT_IPC.prepare, scope, signed(policy, "exam-policy")) as { preflightId: string };
  const request = { requestId: randomUUID(), preflightId: prepared.preflightId };
  const enter = () => invoke(LOCKDOWN_IPC.entry, request) as Promise<LockdownResult>;
  const state = () => invoke(LOCKDOWN_IPC.state) as Promise<LockdownState>;
  const identity = { ...scope, schemaVersion: 1, sessionId: "session-1", attemptId: "attempt-1" };
  const evidence = (s: LockdownState, override: Record<string, unknown> = {}) => signed({ ...identity, purpose: "exam-admission", lockdownId: s.lockdownId, deviceChallenge: s.deviceChallenge, policyChallenge: s.policyChallenge, policyId: "policy-1", policyVersion: 1, issuedAt: 1000, expiresAt: 61000, serverTime: 1000, deadline: 1801000, ...override }, "exam-admission");
  return { watchdog, invoke, enter, state, evidence, event, frame, lockdown, demo, request, signals, restricted: () => restricted, setNow: (n: number) => { now = n; }, skewWall: (ms: number) => { wallSkew = ms; }, observe: (value: typeof observed) => { observed = value; } };
}
