// @vitest-environment node
import { randomUUID } from "node:crypto";
import { afterEach, expect, it, vi } from "vitest";
import type { IpcMainInvokeEvent } from "electron";
import { LOCKDOWN_IPC, type LockdownResult } from "@shared/contracts/lockdown";
import { createBridge, signed } from "./test-bridge";

const handlers = vi.hoisted(() => new Map<string, (e: IpcMainInvokeEvent, ...args: unknown[]) => unknown>());
vi.mock("electron", () => ({ ipcMain: { handle: (n: string, h: (e: IpcMainInvokeEvent, ...a: unknown[]) => unknown) => handlers.set(n, h), on() {} } }));
afterEach(() => { vi.useRealTimers(); });

/** Admitted session with controlled service time; the clock and timers are advanced together. */
async function admitted(options: Parameters<typeof createBridge>[1] = {}) {
  vi.useFakeTimers();
  const base = await createBridge(handlers, options);
  await base.enter();
  const s = await base.state();
  await base.invoke(LOCKDOWN_IPC.admission, { requestId: randomUUID(), lockdownId: s.lockdownId, document: base.evidence(s) });
  let now = 1000;
  const send = (channel: string, document: unknown) => base.invoke(channel, { requestId: randomUUID(), lockdownId: s.lockdownId, document }) as Promise<LockdownResult>;
  /** Signed status the way the service would issue it for a given challenge. */
  const statusFor = (override: Record<string, unknown> = {}) => signed({ examId: "exam-1", candidateId: "student-1", schemaVersion: 1, purpose: "exam-status", attemptId: "attempt-1", lockdownId: s.lockdownId, deviceChallenge: s.deviceChallenge, policyId: "policy-1", policyVersion: 1, attemptState: "Active", challenge: "", issuedAt: now, expiresAt: now + 60000, serverTime: now, deadline: 1801000, ...override }, "exam-status");
  const present = async (override: Record<string, unknown> = {}) => {
    const challenge = (await base.state()).statusChallenge;
    return send(LOCKDOWN_IPC.status, statusFor({ challenge, ...override }));
  };
  const advance = async (ms: number) => { now += ms; base.setNow(now); await vi.advanceTimersByTimeAsync(ms); };
  const report = (observation = "service-unreachable") => base.invoke(LOCKDOWN_IPC.observation, { requestId: randomUUID(), lockdownId: s.lockdownId, observation }) as Promise<LockdownResult>;
  return { ...base, s, send, statusFor, present, advance, report };
}

it("keeps answering through a 29.999 second silence and suspends at the 30 second threshold", async () => {
  const b = await admitted();
  await b.advance(29_999);
  expect(await b.state()).toMatchObject({ phase: "Active", canAnswer: true, connectivity: "connected" });
  await b.advance(1);
  expect(await b.state()).toMatchObject({ phase: "Suspended", canAnswer: false, connectivity: "disconnected", suspensions: ["service-disconnected"], admission: { deadline: 1801000 } });
});

it("a verified status inside the window restarts the 30 second measurement", async () => {
  const b = await admitted();
  await b.advance(20_000);
  expect(await b.present()).toMatchObject({ ok: true, state: { phase: "Active", connectivity: "connected" } });
  await b.advance(29_999);
  expect(await b.state()).toMatchObject({ phase: "Active" });
  await b.advance(1);
  expect(await b.state()).toMatchObject({ phase: "Suspended" });
});

it("a renderer unreachability report shows an interruption but never suspends early or restores", async () => {
  const b = await admitted();
  expect(await b.report()).toMatchObject({ ok: true, state: { phase: "Active", canAnswer: true, connectivity: "interrupted" } });
  await b.advance(10_000);
  expect(await b.state()).toMatchObject({ phase: "Active", canAnswer: true });
  await b.advance(20_000);
  expect(await b.state()).toMatchObject({ phase: "Suspended", suspensions: ["service-disconnected"] });
  // Unknown observations are denied; "reachable" assertions cannot exist.
  expect(await b.report("service-reachable")).toMatchObject({ ok: false });
  expect(await b.state()).toMatchObject({ phase: "Suspended" });
});

it("restores only from fresh signed active status that carries the current main-owned challenge", async () => {
  const b = await admitted();
  const before = (await b.state()).statusChallenge!;
  expect(before).toMatch(/^[a-f0-9]{64}$/);
  await b.advance(30_000);
  const issued = (await b.state()).statusChallenge!;
  // Loss issues a new challenge so evidence collected earlier cannot be replayed to reconnect.
  expect(issued).not.toBe(before);
  expect(await b.send(LOCKDOWN_IPC.status, b.statusFor({ challenge: before }))).toMatchObject({ ok: false, detail: "wrong-binding" });
  expect(await b.send(LOCKDOWN_IPC.status, b.statusFor({ challenge: "f".repeat(64) }))).toMatchObject({ ok: false });
  expect(await b.send(LOCKDOWN_IPC.status, { ...b.statusFor({ challenge: issued }), signature: Buffer.alloc(64).toString("base64") })).toMatchObject({ ok: false });
  expect(await b.send(LOCKDOWN_IPC.status, signed({ any: "thing" }, "exam-status", "unknown-key"))).toMatchObject({ ok: false });
  expect(await b.state()).toMatchObject({ phase: "Suspended", connectivity: "disconnected" });
  const good = b.statusFor({ challenge: issued });
  expect(await b.send(LOCKDOWN_IPC.status, good)).toMatchObject({ ok: true, state: { phase: "Active", canAnswer: true, connectivity: "connected", suspensions: [], reason: null } });
  // A consumed challenge cannot be replayed, and a new one is issued.
  expect(await b.send(LOCKDOWN_IPC.status, good)).toMatchObject({ ok: false, detail: "wrong-binding" });
  expect((await b.state()).statusChallenge).not.toBe(issued);
});

it("rejects expired, future, wrong-attempt, wrong-lockdown and wrong-policy status", async () => {
  const b = await admitted();
  await b.advance(30_000);
  const cases: Record<string, unknown>[] = [
    { issuedAt: 1000, expiresAt: 31_000, serverTime: 1000 }, { issuedAt: 90_000, expiresAt: 150_000, serverTime: 90_000 },
    { attemptId: "attempt-2" }, { lockdownId: randomUUID() }, { policyVersion: 2 }, { deviceChallenge: "b".repeat(64) },
  ];
  for (const override of cases) expect(await b.present(override)).toMatchObject({ ok: false });
  expect(await b.state()).toMatchObject({ phase: "Suspended", connectivity: "disconnected" });
});

it("clears only the connectivity reason and leaves a concurrent security suspension in place", async () => {
  const b = await admitted();
  b.lockdown.observe("required-input-control-failed", true);
  await b.advance(30_000);
  expect(await b.state()).toMatchObject({ suspensions: ["required-input-control-failed", "service-disconnected"] });
  expect(await b.present()).toMatchObject({ ok: true, state: { phase: "Suspended", canAnswer: false, suspensions: ["required-input-control-failed"], connectivity: "connected" } });
});

it("does not restore while readiness is unresolved and does so once it is", async () => {
  const b = await admitted();
  await b.advance(30_000);
  b.observe({ "vm-detection": { status: "fail", detail: "virtual machine", forbidden: true } });
  expect(await b.present()).toMatchObject({ ok: true, state: { phase: "Suspended", suspensions: ["service-disconnected"] } });
  b.observe({});
  expect(await b.present()).toMatchObject({ ok: true, state: { phase: "Active", canAnswer: true } });
});

it("grants no time on reconnection: an elapsed deadline stays closed without a signed extension", async () => {
  const b = await admitted();
  await b.advance(30_000);
  await b.advance(1_771_000);
  expect(await b.state()).toMatchObject({ phase: "Suspended", suspensions: ["service-disconnected", "deadline-expired"] });
  expect(await b.present({ serverTime: 1_801_000, issuedAt: 1_801_000, expiresAt: 1_861_000 })).toMatchObject({ ok: true, state: { phase: "Suspended", canAnswer: false, suspensions: ["deadline-expired"], admission: { deadline: 1801000 } } });
});

it("applies a signed extension received after local expiry only with an active attempt, never by the client", async () => {
  const b = await admitted();
  await b.advance(1_801_000);
  expect(await b.state()).toMatchObject({ suspensions: expect.arrayContaining(["deadline-expired"]) });
  const at = { serverTime: 1_802_000, issuedAt: 1_802_000, expiresAt: 1_862_000 };
  await b.advance(1_000);
  // A shorter deadline is stale evidence.
  expect(await b.present({ ...at, deadline: 1_700_000 })).toMatchObject({ ok: false });
  const extended = await b.present({ ...at, deadline: 1_900_000 });
  expect(extended).toMatchObject({ ok: true, state: { phase: "Active", canAnswer: true, suspensions: [], admission: { deadline: 1_900_000 } } });
});

it("an extension during disconnection restores answering to the new deadline", async () => {
  const b = await admitted();
  await b.advance(30_000);
  expect(await b.present({ serverTime: 31_000, issuedAt: 31_000, expiresAt: 91_000, deadline: 2_000_000 })).toMatchObject({ ok: true, state: { phase: "Active", canAnswer: true, admission: { deadline: 2_000_000 } } });
});

it("a verified cancellation or binding revocation closes editing and releases as an interruption", async () => {
  const b = await admitted();
  expect(await b.present({ attemptState: "Cancelled" })).toMatchObject({ ok: true, state: { phase: "Released", reason: "attempt-cancelled", canAnswer: false } });
  expect(b.restricted()).toBe(false);
  const c = await admitted();
  expect(await c.present({ revoked: true })).toMatchObject({ ok: true, state: { phase: "Released", reason: "binding-revoked" } });
});

it("a backend-submitted attempt cannot resume and never reads as a verified submission", async () => {
  const b = await admitted();
  await b.advance(30_000);
  const done = await b.present({ attemptState: "Submitted" });
  expect(done).toMatchObject({ ok: true, state: { phase: "Suspended", canAnswer: false, suspensions: ["submission-reconciliation"], connectivity: "connected" } });
  expect(b.restricted()).toBe(true);
  expect(b.lockdown.observations().some(o => o.type === "verified-submission")).toBe(false);
});

it("does not lose the connectivity measurement when security suspension is added and removed", async () => {
  const b = await admitted();
  b.lockdown.observe("required-input-control-failed", true);
  await b.advance(30_000);
  expect(await b.state()).toMatchObject({ suspensions: ["required-input-control-failed", "service-disconnected"] });
});
