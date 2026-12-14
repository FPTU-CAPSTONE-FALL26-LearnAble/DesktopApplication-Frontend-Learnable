// @vitest-environment node
import { randomUUID } from "node:crypto";
import { afterEach, expect, it, vi } from "vitest";
import type { IpcMainInvokeEvent } from "electron";
import { capabilities, type Capability, type Observation } from "@shared/contracts/preflight";
import { LOCKDOWN_IPC } from "@shared/contracts/lockdown";
import { AdmissionRefused, type AdmittedAttempt, type AttemptIdentity } from "./admission-source";

const handlers = vi.hoisted(() => new Map<string, (e: IpcMainInvokeEvent, ...args: unknown[]) => unknown>());
vi.mock("electron", () => ({ ipcMain: { handle: (n: string, h: (e: IpcMainInvokeEvent, ...a: unknown[]) => unknown) => handlers.set(n, h), on: () => {} } }));
import { createBridge } from "./test-bridge";
afterEach(() => { vi.useRealTimers(); handlers.clear(); });

const identity = { scheduleId: "11111111-1111-4111-8111-111111111111", enrollmentId: "22222222-2222-4222-8222-222222222222", candidateId: "33333333-3333-4333-8333-333333333333" };
const attemptId = "44444444-4444-4444-8444-444444444444";
const read = (overrides: Partial<AttemptIdentity> = {}): AttemptIdentity => ({ ...identity, attemptId, deadline: 1_801_000, serverTime: 1000, status: "Active", ...overrides });
const ready: Observation = { status: "pass", detail: "ok" };

/** Admitted schedule session whose attempt reads are scripted; `service` is what main's own poll receives. */
async function admitted() {
  vi.useFakeTimers();
  let now = 1000;
  const service = { next: (): Promise<AttemptIdentity> => Promise.resolve(read({ serverTime: now })) };
  const calls = vi.fn();
  const admission = {
    admit: async (): Promise<AdmittedAttempt> => ({ ...read(), candidateId: identity.candidateId } as AdmittedAttempt),
    attempt: (...args: unknown[]) => { calls(...args); return service.next(); },
    receipt: async () => { throw new AdmissionRefused("unavailable"); },
    identify: async () => { throw new AdmissionRefused("unauthorized"); },
  };
  let overrides: Partial<Record<Capability, Observation>> = {};
  const b = await createBridge(handlers, { schedule: { identity, admission }, observe: async () => ({ ...Object.fromEntries(capabilities.map(id => [id, ready])), ...overrides }) });
  await b.enter();
  const s = await b.state();
  const advance = async (ms: number) => { now += ms; b.setNow(now); await vi.advanceTimersByTimeAsync(ms); };
  const script = (fn: () => Promise<AttemptIdentity>) => { service.next = fn; };
  const down = () => script(() => Promise.reject(new AdmissionRefused("unavailable")));
  const up = (overrides: Partial<AttemptIdentity> = {}) => script(() => Promise.resolve(read({ serverTime: now, ...overrides })));
  return { ...b, observe: (value: typeof overrides) => { overrides = value; }, s, advance, down, up, calls };
}

it("main's own poll keeps the connection alive indefinitely while the service answers", async () => {
  const b = await admitted();
  await b.advance(120_000);
  expect(b.calls).toHaveBeenCalled();
  expect(await b.state()).toMatchObject({ phase: "Active", canAnswer: true, connectivity: "connected" });
});

it("keeps answering through 29.999 seconds without service and suspends at 30 seconds", async () => {
  const b = await admitted();
  b.down();
  await b.advance(29_999);
  expect(await b.state()).toMatchObject({ phase: "Active", canAnswer: true });
  await b.advance(1);
  expect(await b.state()).toMatchObject({ phase: "Suspended", canAnswer: false, connectivity: "disconnected", suspensions: ["service-disconnected"] });
});

it("a failed read of main's own starts the interruption notice, counting down from the last contact", async () => {
  const b = await admitted();
  const before = (await b.state()).sequence;
  b.down();
  await b.advance(10_000);
  const interrupted = await b.state();
  expect(interrupted).toMatchObject({ phase: "Active", canAnswer: true, connectivity: "interrupted", graceEndsAt: 31_000 });
  expect(interrupted.sequence).toBeGreaterThan(before);
  // Further failures leave the window where it was: only a response main receives can move it.
  await b.advance(10_000);
  expect(await b.state()).toMatchObject({ connectivity: "interrupted", graceEndsAt: 31_000, canAnswer: true });
  await b.advance(10_000);
  expect(await b.state()).toMatchObject({ phase: "Suspended", connectivity: "disconnected", graceEndsAt: null });
});

it("ends the interruption notice when main itself hears from the service again, without suspending", async () => {
  const b = await admitted();
  b.down();
  await b.advance(10_000);
  expect(await b.state()).toMatchObject({ connectivity: "interrupted" });
  b.up();
  await b.advance(10_000);
  expect(await b.state()).toMatchObject({ phase: "Active", canAnswer: true, connectivity: "connected", graceEndsAt: null, suspensions: [] });
});

it("restores only when main itself receives an active response, and clears only the connectivity reason", async () => {
  const b = await admitted();
  b.lockdown.observe("required-input-control-failed", true);
  b.down();
  await b.advance(30_000);
  expect(await b.state()).toMatchObject({ suspensions: ["required-input-control-failed", "service-disconnected"] });
  b.up();
  await b.advance(10_000);
  expect(await b.state()).toMatchObject({ phase: "Suspended", connectivity: "connected", suspensions: ["required-input-control-failed"] });
});

it("resumes answering on reconnect when nothing else is held and readiness holds", async () => {
  const b = await admitted();
  b.down();
  await b.advance(30_000);
  b.up();
  await b.advance(10_000);
  expect(await b.state()).toMatchObject({ phase: "Active", canAnswer: true, connectivity: "connected", suspensions: [] });
});

it("does not forgive service loss while readiness is unresolved", async () => {
  const b = await admitted();
  b.down();
  await b.advance(30_000);
  b.observe({ "vm-detection": { status: "fail", detail: "virtual machine", forbidden: true } });
  b.up();
  await b.advance(10_000);
  expect(await b.state()).toMatchObject({ phase: "Suspended", suspensions: ["service-disconnected"] });
  b.observe({});
  await b.advance(10_000);
  expect(await b.state()).toMatchObject({ phase: "Active", suspensions: [] });
});

it("accepts an approved extension during disconnection and restores answering to the new deadline", async () => {
  const b = await admitted();
  b.down();
  await b.advance(30_000);
  b.up({ deadline: 2_401_000 });
  await b.advance(10_000);
  expect(await b.state()).toMatchObject({ phase: "Active", canAnswer: true, admission: { deadline: 2_401_000 } });
});

it("keeps polling after an extension, so the connection stays alive and a second extension still applies", async () => {
  const b = await admitted();
  b.up({ deadline: 2_401_000 });
  await b.advance(10_000);
  expect(await b.state()).toMatchObject({ phase: "Active", admission: { deadline: 2_401_000 } });
  b.calls.mockClear();
  await b.advance(60_000);
  expect(b.calls).toHaveBeenCalled();
  expect(await b.state()).toMatchObject({ phase: "Active", canAnswer: true, connectivity: "connected", suspensions: [] });
  b.up({ deadline: 3_001_000 });
  await b.advance(10_000);
  expect(await b.state()).toMatchObject({ phase: "Active", admission: { deadline: 3_001_000 } });
});

it("never shortens a deadline and does not count that response as service contact", async () => {
  const b = await admitted();
  b.up({ deadline: 1_000_000 });
  await b.advance(40_000);
  expect(await b.state()).toMatchObject({ admission: { deadline: 1_801_000 }, connectivity: "disconnected", suspensions: ["service-disconnected"] });
});

it("ignores a response whose service time moves behind already trusted time", async () => {
  const b = await admitted();
  await b.advance(60_000);
  b.up({ serverTime: 1000, deadline: 9_000_000 });
  await b.advance(40_000);
  expect(await b.state()).toMatchObject({ admission: { deadline: 1_801_000 }, suspensions: ["service-disconnected"] });
});

it("an extension after local expiry reopens answering only from an active attempt with time remaining", async () => {
  const b = await admitted();
  b.down();
  await b.advance(1_801_000);
  expect(await b.state()).toMatchObject({ suspensions: expect.arrayContaining(["deadline-expired"]) });
  b.up({ deadline: 1_801_000 });
  await b.advance(10_000);
  expect(await b.state()).toMatchObject({ canAnswer: false, suspensions: ["deadline-expired"] });
  b.up({ deadline: 2_500_000 });
  await b.advance(10_000);
  expect(await b.state()).toMatchObject({ phase: "Active", canAnswer: true, suspensions: [], admission: { deadline: 2_500_000 } });
});

it("applies an extension between admission and the snapshot retrieval through reconcile", async () => {
  const b = await admitted();
  b.up({ deadline: 2_401_000 });
  expect(await b.invoke(LOCKDOWN_IPC.reconcile, { requestId: randomUUID(), lockdownId: b.s.lockdownId })).toMatchObject({ ok: true, state: { phase: "Active", admission: { deadline: 2_401_000 } } });
});

it("a cancelled attempt stops editing and releases as an interruption", async () => {
  const b = await admitted();
  b.up({ status: "Cancelled" });
  await b.advance(10_000);
  expect(await b.state()).toMatchObject({ phase: "Released", reason: "attempt-cancelled", canAnswer: false });
  expect(b.restricted()).toBe(false);
});

it("a submitted or deadline-finalized attempt is held for reconciliation with the authoritative outcome", async () => {
  const b = await admitted();
  b.down();
  await b.advance(30_000);
  b.up({ status: "Submitted" });
  await b.advance(10_000);
  expect(await b.state()).toMatchObject({ phase: "Suspended", canAnswer: false, connectivity: "connected", suspensions: ["submission-reconciliation"] });
  expect(b.restricted()).toBe(true);
});

it("stops polling once the lockdown is released", async () => {
  const b = await admitted();
  b.lockdown.emergencyExit(b.s.lockdownId!);
  b.calls.mockClear();
  await b.advance(60_000);
  expect(b.calls).not.toHaveBeenCalled();
});
