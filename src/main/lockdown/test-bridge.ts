import { randomUUID } from "node:crypto";
import { vi } from "vitest";
import type { BrowserWindow, IpcMainInvokeEvent } from "electron";
import { capabilities, PREFLIGHT_IPC, type Capability, type Observation } from "@shared/contracts/preflight";
import { LOCKDOWN_IPC, type LockdownResult, type LockdownState, type WindowControlFailure } from "@shared/contracts/lockdown";
import { createPreflight, type InstitutionRules } from "../preflight/coordinator";
import { registerPreflightHandlers } from "../preflight/ipc";
import { createDemoRecovery } from "../demo-recovery/coordinator";
import { createProcessObserver, type ProcessSource } from "../processes/observer";
import { createVmObserver, type VmSource } from "../vm/observer";
import { createInputObserver, type InputSource } from "../input/observer";
import { createLockdown } from "./coordinator";
import { registerLockdownHandlers } from "./ipc";
import { AdmissionRefused, type AdmissionSource, type AdmittedAttempt } from "./admission-source";
import type { ScheduleIdentity } from "../preflight/schedule-source";

/** Default schedule the bridge admits when a test does not script its own. */
export const scheduleIdentity: ScheduleIdentity = { scheduleId: "11111111-1111-4111-8111-111111111111", enrollmentId: "22222222-2222-4222-8222-222222222222", candidateId: "33333333-3333-4333-8333-333333333333" };
export const attemptId = "44444444-4444-4444-8444-444444444444";
export const admittedAttempt = (overrides: Partial<AdmittedAttempt> = {}): AdmittedAttempt => ({ ...scheduleIdentity, attemptId, deadline: 1_801_000, serverTime: 1000, status: "Active", ...overrides });
/** A fake main-owned admission source that admits the default attempt and has no receipt yet. */
export function admissionSource(overrides: Partial<AdmissionSource> = {}): AdmissionSource {
  return { admit: async () => admittedAttempt(), attempt: async () => admittedAttempt(), receipt: async () => { throw new AdmissionRefused("unavailable"); }, identify: async () => { throw new AdmissionRefused("unauthorized"); }, ...overrides };
}

type BridgeOptions = { acquireFails?: boolean; recoveryFails?: boolean; rendererUrl?: string; navigation?: Record<string, string[]>; required?: Capability[]; observe?: () => Promise<Partial<Record<Capability, Observation>>>; surfaces?: Parameters<typeof createLockdown>[0]["surfaces"]; clipboard?: Record<string, unknown>; forbiddenApplications?: string[]; approvedAssistiveTools?: string[]; processes?: ProcessSource; vm?: VmSource; input?: InputSource; audit?: Parameters<typeof createLockdown>[0]["audit"]; profile?: "demo" | "student-owned"; schedule?: { identity: ScheduleIdentity; admission: AdmissionSource }; admission?: AdmissionSource; signIn?: Parameters<typeof createLockdown>[0]["signIn"] };

/**
 * Real lockdown, preflight and demo coordinators behind the registered IPC handlers; only OS controls and the backend are
 * faked. Without a scripted `schedule`, the default attempt is admitted under permissive institution rules that each test
 * narrows through `required`, `navigation`, `clipboard` and the application lists.
 */
export async function createBridge(handlers: Map<string, (e: IpcMainInvokeEvent, ...args: unknown[]) => unknown>, options: BridgeOptions = {}) {
  const schedule = options.schedule ?? { identity: scheduleIdentity, admission: options.admission ?? admissionSource() };
  const rules: InstitutionRules | undefined = options.schedule ? undefined : {
    navigation: { app: [], resources: [], api: [], media: [], authentication: [], ...options.navigation },
    capabilities: capabilities.map(id => ({ id, required: options.required?.includes(id) ?? false })),
    forbiddenApplications: options.forbiddenApplications ?? [], approvedAssistiveTools: options.approvedAssistiveTools ?? ["nvda.exe"],
    clipboard: { clearOnEntry: false, allowCopy: true, allowPaste: true, accommodation: "", ...options.clipboard },
  };
  let now = 1000, wallSkew = 0, restricted = false, observed: Partial<Record<Capability, Observation>> = {};
  /** What the independent watchdog would report; lets a test drive its release paths. */
  const watchdog = { failed: () => {}, expired: () => {} };
  const demo = createDemoRecovery({ now: () => now, registerEscape: () => !options.recoveryFails, unregisterEscape() {}, launch: async (failed, expired) => { watchdog.failed = failed; watchdog.expired = expired; return { release() {} }; } });
  const processes = options.processes && createProcessObserver(options.processes, { pollMs: 5 });
  const input = options.input && createInputObserver(options.input, { pollMs: 5 });
  const vm = options.vm && createVmObserver(options.vm);
  const base = options.observe ?? (async () => observed);
  const preflight = createPreflight({ now: () => now + wallSkew, schedule: { read: async () => schedule.identity }, scheduleProfile: options.profile ?? "demo", rules, observe: async p => ({ ...await base(), ...(processes && { "forbidden-applications": (await processes.assess(p)).observation }), ...(vm && { "vm-detection": (await vm.assess()).observation }), ...(input && { "input-restrictions": (await input.assess()).observation }) }) });
  const signals: { fail(how?: WindowControlFailure): void; focus(focused: boolean): void } = { fail: () => {}, focus: () => {} };
  const lockdown = createLockdown({ admission: schedule.admission, signIn: options.signIn, audit: options.audit, preflight, demo, now: () => now + wallSkew, monotonicNow: () => now, surfaces: options.surfaces, processes: processes && ((p, report, lifetimeMs) => processes.start(p, report, lifetimeMs)), input: input && ((_p, handlers, lifetimeMs) => input.start(handlers, lifetimeMs)), acquire: async (failed, focused) => { if (options.acquireFails) throw new Error("Window acquisition failed"); signals.fail = failed; signals.focus = focused; restricted = true; return () => { restricted = false; }; } });
  const rendererUrl = options.rendererUrl ?? "file:///app/index.html";
  const frame = { url: `${rendererUrl}#/exam`, send: vi.fn() };
  const contents = { mainFrame: frame, send: vi.fn(), isDestroyed: () => false };
  const event = { sender: contents, senderFrame: frame } as unknown as IpcMainInvokeEvent;
  const window = { isDestroyed: () => false, webContents: contents } as unknown as BrowserWindow;
  registerPreflightHandlers(preflight, () => window, rendererUrl, () => lockdown.state().phase === "Idle");
  registerLockdownHandlers(lockdown, () => window, rendererUrl);
  const invoke = async (channel: string, ...args: unknown[]) => handlers.get(channel)!(event, ...args);
  const reviewed = await invoke(PREFLIGHT_IPC.prepareSchedule, { scheduleId: schedule.identity.scheduleId }) as { ok: boolean; preflight: { preflightId: string } };
  const request = { requestId: randomUUID(), preflightId: reviewed.preflight.preflightId };
  const enter = () => invoke(LOCKDOWN_IPC.entry, request) as Promise<LockdownResult>;
  const state = () => invoke(LOCKDOWN_IPC.state) as Promise<LockdownState>;
  return { watchdog, invoke, enter, state, event, frame, lockdown, demo, request, signals, restricted: () => restricted, setNow: (n: number) => { now = n; }, skewWall: (ms: number) => { wallSkew = ms; }, observe: (value: typeof observed) => { observed = value; } };
}
