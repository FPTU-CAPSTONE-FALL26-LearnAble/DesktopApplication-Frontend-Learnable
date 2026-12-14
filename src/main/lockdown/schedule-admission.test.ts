// @vitest-environment node
import { randomUUID } from "node:crypto";
import { expect, it, vi } from "vitest";
import type { IpcMainInvokeEvent } from "electron";
import { capabilities, type Observation } from "@shared/contracts/preflight";
import { LOCKDOWN_IPC } from "@shared/contracts/lockdown";
import { AdmissionRefused, type AdmissionSource, type AdmittedAttempt, type AttemptIdentity } from "./admission-source";

const handlers = vi.hoisted(() => new Map<string, (e: IpcMainInvokeEvent, ...args: unknown[]) => unknown>());
vi.mock("electron", () => ({ ipcMain: { handle: (n: string, h: (e: IpcMainInvokeEvent, ...a: unknown[]) => unknown) => handlers.set(n, h), on: () => {} } }));
import { createBridge } from "./test-bridge";

const identity = { scheduleId: "11111111-1111-4111-8111-111111111111", enrollmentId: "22222222-2222-4222-8222-222222222222", candidateId: "33333333-3333-4333-8333-333333333333" };
const attemptId = "44444444-4444-4444-8444-444444444444";
const admitted = (overrides: Partial<AdmittedAttempt> = {}): AdmittedAttempt => ({ ...identity, attemptId, deadline: 1_801_000, serverTime: 1000, status: "Active", ...overrides });

const ready: Observation = { status: "pass", detail: "ok" };
/** A fake of the main-owned admission source: scripted outcomes, no evidence to present. */
function source(admit: (signal?: AbortSignal) => Promise<AdmittedAttempt>, attempt: () => Promise<AttemptIdentity> = async () => admitted()): AdmissionSource & { admit: ReturnType<typeof vi.fn> } {
  return { admit: vi.fn((_scheduleId: string, signal?: AbortSignal) => admit(signal)), attempt: vi.fn(attempt), receipt: vi.fn(async () => { throw new AdmissionRefused("unavailable"); }), identify: async () => { throw new AdmissionRefused("unauthorized"); } };
}
const bridge = (admission: AdmissionSource, options: Parameters<typeof createBridge>[1] = {}) => createBridge(handlers, { schedule: { identity, admission }, observe: async () => Object.fromEntries(capabilities.map(id => [id, ready])), ...options });

it("on entry main arms controls, admits the attempt itself and goes active with a main-built admission record", async () => {
  const b = await bridge(source(async () => admitted()));
  const result = await b.enter();
  expect(result).toMatchObject({ ok: true, state: { phase: "Active", canAnswer: true, examId: identity.scheduleId, candidateId: identity.candidateId, admission: {
    schemaVersion: 2, scheduleId: identity.scheduleId, enrollmentId: identity.enrollmentId, candidateId: identity.candidateId,
    attemptId, sessionId: attemptId, deadline: 1_801_000, serverTime: 1000 } } });
  const s = await b.state();
  expect(s.admission).toMatchObject({ lockdownId: s.lockdownId, deviceChallenge: s.deviceChallenge, policyChallenge: s.policyChallenge });
  expect(b.restricted()).toBe(true);
});

it("arms reversible controls before admission starts", async () => {
  let armedAtAdmission: boolean | undefined;
  let b!: Awaited<ReturnType<typeof bridge>>;
  const admission = source(async () => { armedAtAdmission = b.restricted(); return admitted(); });
  b = await bridge(admission);
  await b.enter();
  expect(armedAtAdmission).toBe(true);
});

it("rolls back controls when admission is refused or unconfirmed", async () => {
  const b = await bridge(source(async () => { throw new AdmissionRefused("unavailable"); }));
  expect(await b.enter()).toMatchObject({ ok: true, state: { phase: "Released", canAnswer: false, admission: null } });
  expect(b.restricted()).toBe(false);
});

it.each(["EXAM_NOT_OPEN", "CHECK_IN_REQUIRED", "PAPER_UNAVAILABLE"] as const)("releases a %s start refusal as that typed refusal, exactly as any failed admission", async code => {
  const b = await bridge(source(async () => { throw new AdmissionRefused(code); }));
  expect(await b.enter()).toMatchObject({ ok: true, state: { phase: "Released", reason: `start-refused:${code}`, canAnswer: false, admission: null } });
  expect(b.restricted()).toBe(false);
});

it("rolls back when admission is not confirmed within the existing 15-second bound", async () => {
  vi.useFakeTimers();
  try {
    const b = await bridge(source(signal => new Promise((_resolve, reject) => signal?.addEventListener("abort", () => reject(new AdmissionRefused("unavailable"))))));
    const entering = b.enter();
    await vi.advanceTimersByTimeAsync(15_001);
    expect(await entering).toMatchObject({ ok: true, state: { phase: "Released", reason: "admission-timeout", admission: null } });
    expect(b.restricted()).toBe(false);
  } finally { vi.useRealTimers(); }
});

it.each([
  ["another candidate", { candidateId: "99999999-9999-4999-8999-999999999999" }],
  ["another enrollment", { enrollmentId: "99999999-9999-4999-8999-999999999999" }],
  ["another schedule", { scheduleId: "99999999-9999-4999-8999-999999999999" }],
  ["an already passed deadline", { deadline: 1000 }],
])("rejects an admission for %s and releases", async (_name, override) => {
  const b = await bridge(source(async () => admitted(override)));
  expect(await b.enter()).toMatchObject({ ok: true, state: { phase: "Released", admission: null } });
  expect(b.restricted()).toBe(false);
});

it("a restart binds the same attempt to a new lockdown without changing its deadline", async () => {
  const backend = source(async () => admitted());
  const first = await bridge(backend); await first.enter(); const one = await first.state();
  handlers.clear();
  const second = await bridge(backend); await second.enter(); const two = await second.state();
  expect(two.lockdownId).not.toBe(one.lockdownId);
  expect(two.admission).toMatchObject({ attemptId, deadline: one.admission!.deadline });
});

it("reconciles the attempt in main: same attempt with a later deadline is an extension, an earlier one or another attempt is rejected", async () => {
  let reading: AttemptIdentity = admitted();
  const b = await bridge(source(async () => admitted(), async () => reading));
  await b.enter(); const s = await b.state();
  const reconcile = () => b.invoke(LOCKDOWN_IPC.reconcile, { requestId: randomUUID(), lockdownId: s.lockdownId });

  reading = admitted({ deadline: 2_401_000 });
  expect(await reconcile()).toMatchObject({ ok: true, state: { phase: "Active", admission: { attemptId, deadline: 2_401_000 } } });

  reading = admitted({ deadline: 1_000_000 });
  expect(await reconcile()).toMatchObject({ ok: false });
  reading = admitted({ attemptId: "55555555-5555-4555-8555-555555555555", deadline: 3_000_000 });
  expect(await reconcile()).toMatchObject({ ok: false });
  reading = admitted({ enrollmentId: "99999999-9999-4999-8999-999999999999", deadline: 3_000_000 });
  expect(await reconcile()).toMatchObject({ ok: false });
  expect(await b.state()).toMatchObject({ phase: "Active", admission: { attemptId, deadline: 2_401_000 } });
});

it("arms and admits a main-built schedule policy with the emergency exit kept", async () => {
  const backend = source(async () => admitted());
  const b = await bridge(backend);
  expect(await b.enter()).toMatchObject({ ok: true, state: { phase: "Active", admission: { attemptId } } });
  expect(backend.admit).toHaveBeenCalledTimes(1);
  expect(b.restricted()).toBe(true);
});

it("arms the restriction lease to the shift end plus the margin, or the ceiling when the end is unknown", async () => {
  // The bridge's wall and monotonic clocks both read 1000 at entry.
  const ending = await bridge(source(async () => admitted()), { schedule: { identity: { ...identity, windowEndsAt: 1000 + 3_600_000 }, admission: source(async () => admitted()) } });
  await ending.enter();
  expect(ending.demo.state()).toMatchObject({ phase: "active", leaseMs: 3_600_000 + 600_000, deadline: 1000 + 3_600_000 + 600_000 });
  const unknown = await bridge(source(async () => admitted()));
  await unknown.enter();
  expect(unknown.demo.state()).toMatchObject({ phase: "active", leaseMs: 21_600_000 });
});
