// @vitest-environment node
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { expect, it, vi } from "vitest";
import type { IpcMainInvokeEvent } from "electron";
import { LOCKDOWN_IPC, type LockdownResult } from "@shared/contracts/lockdown";
import { decodeStaffChallenge, encodeStaffToken, decodeStaffToken } from "@shared/contracts/staff-authorization";
import { createBridge, privateKey, signed } from "./test-bridge";

const handlers = vi.hoisted(() => new Map<string, (e: IpcMainInvokeEvent, ...args: unknown[]) => unknown>());
vi.mock("electron", () => ({ ipcMain: { handle: (n: string, h: (e: IpcMainInvokeEvent, ...a: unknown[]) => unknown) => handlers.set(n, h), on() {} } }));
const staffPublic = readFileSync("fixtures/staff-issuer/public.pem", "utf8");
const staffKeys = { "staff-test": staffPublic, "staff-development-only": staffPublic };
const staffPrivate = readFileSync("fixtures/staff-issuer/private.pem", "utf8");
const staffSigned = (value: unknown, purpose = "staff-authorization", keyId = "staff-test", key = staffPrivate) => signed(value, purpose, keyId, key);

async function session(keys: Record<string, string> | undefined = staffKeys) {
  const base = await createBridge(handlers, { staffKeys: keys });
  const scope = { examId: "exam-1", candidateId: "student-1" };
  await base.enter();
  const s = await base.state();
  await base.invoke(LOCKDOWN_IPC.admission, { requestId: randomUUID(), lockdownId: s.lockdownId, document: base.evidence(s) });
  let now = 1000;
  let counter = 0;
  const authorization = (override: Record<string, unknown> = {}) => ({ schemaVersion: 1, purpose: "staff-authorization", action: "resume", authorizationId: `auth-${++counter}`, nonce: randomBytes(16).toString("hex"), issuer: "staff-1", lockdownId: s.lockdownId, attemptId: "attempt-1", deviceChallenge: s.deviceChallenge, policyId: "policy-1", policyVersion: 1, reasons: ["process-inspection-unavailable"], issuedAt: now, expiresAt: now + 300000, ...override });
  const send = (channel: string, document: unknown, lockdownId = s.lockdownId) => base.invoke(channel, { requestId: randomUUID(), lockdownId, document }) as Promise<LockdownResult>;
  const resume = (override: Record<string, unknown> = {}) => send(LOCKDOWN_IPC.resume, staffSigned(authorization(override)));
  const exit = (override: Record<string, unknown> = {}) => send(LOCKDOWN_IPC.staffExit, staffSigned(authorization({ action: "exit", reasons: [], ...override })));
  const status = async (override: Record<string, unknown> = {}) => send(LOCKDOWN_IPC.status, signed({ challenge: (await base.state()).statusChallenge, ...scope, schemaVersion: 1, purpose: "exam-status", attemptId: "attempt-1", lockdownId: s.lockdownId, deviceChallenge: s.deviceChallenge, policyId: "policy-1", policyVersion: 1, attemptState: "Active", issuedAt: now, expiresAt: now + 60000, serverTime: now, deadline: 1801000, ...override }, "exam-status"));
  return { ...base, s, send, resume, exit, status, authorization, setNow: (n: number) => { now = n; base.setNow(n); } };
}

it("keeps concurrent suspension reasons, preserves the attempt and publishes a bounded staff challenge", async () => {
  const b = await session();
  expect(b.lockdown.observe("process-inspection-unavailable", true)).toMatchObject({ phase: "Suspended", canAnswer: false, suspensions: ["process-inspection-unavailable"] });
  b.signals.fail();
  const suspended = await b.state();
  expect(suspended).toMatchObject({ phase: "Suspended", canAnswer: false, suspensions: ["process-inspection-unavailable", "required-window-control-failed"], admission: { attemptId: "attempt-1", deadline: 1801000 } });
  expect(suspended.staffChallenge!.length).toBeLessThan(1024);
  expect(decodeStaffChallenge(suspended.staffChallenge!)).toMatchObject({ lockdownId: suspended.lockdownId, attemptId: "attempt-1", deviceChallenge: suspended.deviceChallenge, policyId: "policy-1", reasons: ["process-inspection-unavailable", "required-window-control-failed"] });
  expect(b.restricted()).toBe(true);
});

it("requires restored readiness and a valid resume, clears only authorized reasons and never changes the deadline", async () => {
  const b = await session();
  b.lockdown.observe("process-inspection-unavailable", true);
  b.signals.fail();
  expect(await b.resume()).toMatchObject({ ok: false, error: "DENIED", detail: "not-restored" });
  b.lockdown.observe("process-inspection-unavailable", false);
  expect(await b.state()).toMatchObject({ phase: "Suspended", canAnswer: false });
  expect(await b.resume({ reasons: ["process-inspection-unavailable", "required-window-control-failed"] })).toMatchObject({ ok: false, detail: "not-restored" });
  expect(await b.resume()).toMatchObject({ ok: true, state: { phase: "Suspended", canAnswer: false, suspensions: ["required-window-control-failed"] } });
  expect((await b.state()).admission!.deadline).toBe(1801000);
});

it("resumes answering after the last security reason is cleared", async () => {
  const b = await session();
  b.lockdown.observe("process-inspection-unavailable", true);
  b.lockdown.observe("process-inspection-unavailable", false);
  expect(await b.resume()).toMatchObject({ ok: true, state: { phase: "Active", canAnswer: true, suspensions: [], reason: null, admission: { attemptId: "attempt-1", deadline: 1801000 } } });
  expect(b.lockdown.observations().some(o => o.type === "staff-resume")).toBe(true);
});

it("does not burn a credential while readiness is unresolved", async () => {
  const b = await session();
  b.lockdown.observe("process-inspection-unavailable", true);
  b.lockdown.observe("process-inspection-unavailable", false);
  b.observe({ "vm-detection": { status: "fail", detail: "virtual machine", forbidden: true } });
  const document = staffSigned(b.authorization());
  expect(await b.send(LOCKDOWN_IPC.resume, document)).toMatchObject({ ok: false, detail: "not-restored", retryable: true });
  b.observe({});
  expect(await b.send(LOCKDOWN_IPC.resume, document)).toMatchObject({ ok: true, state: { phase: "Active" } });
});

it.each([
  ["wrong purpose field", { purpose: "exam-admission" }, "invalid-authorization"],
  ["exit credential for resume", { action: "exit", reasons: [] }, "wrong-binding"],
  ["another lockdown", { lockdownId: "00000000-0000-4000-8000-000000000000" }, "wrong-binding"],
  ["another attempt", { attemptId: "attempt-2" }, "wrong-binding"],
  ["another device-session challenge", { deviceChallenge: "b".repeat(64) }, "wrong-binding"],
  ["another policy", { policyId: "policy-2" }, "wrong-binding"],
  ["another policy version", { policyVersion: 2 }, "wrong-binding"],
  ["unrelated reason", { reasons: ["forbidden-process-detected"] }, "wrong-binding"],
  ["expired", { issuedAt: 100, expiresAt: 1000 }, "expired"],
  ["issued in the future", { issuedAt: 20000, expiresAt: 60000 }, "expired"],
  ["excessive validity", { expiresAt: 1000 + 700000 }, "wrong-binding"],
  ["unknown field", { extra: true }, "invalid-authorization"],
])("rejects a staff resume credential that is %s", async (_name, override, detail) => {
  const b = await session();
  b.lockdown.observe("process-inspection-unavailable", true);
  b.lockdown.observe("process-inspection-unavailable", false);
  expect(await b.resume(override)).toMatchObject({ ok: false, error: "DENIED", detail });
  expect(await b.state()).toMatchObject({ phase: "Suspended", canAnswer: false, suspensions: ["process-inspection-unavailable"] });
});

it("rejects malformed, unsigned, untrusted-key, wrong-key and wrong-signature-purpose credentials", async () => {
  const b = await session();
  b.lockdown.observe("process-inspection-unavailable", true);
  b.lockdown.observe("process-inspection-unavailable", false);
  const valid = b.authorization();
  const attempts: unknown[] = [
    { keyId: "staff-test", payload: "{}", signature: "x" }, true, "token",
    staffSigned(valid, "staff-authorization", "unknown-key"),
    staffSigned(valid, "exam-admission"),
    signed(valid, "staff-authorization", "test", privateKey),
    { ...staffSigned(valid), payload: staffSigned(valid).payload.replace("attempt-1", "attempt-9") },
    { ...staffSigned(valid), payload: JSON.stringify(valid, null, 2) },
  ];
  for (const document of attempts) expect(await b.send(LOCKDOWN_IPC.resume, document)).toMatchObject({ ok: false });
  expect(await b.state()).toMatchObject({ phase: "Suspended", suspensions: ["process-inspection-unavailable"] });
  expect(await b.send(LOCKDOWN_IPC.resume, staffSigned(valid))).toMatchObject({ ok: true });
});

it("rejects a replayed credential by identifier or nonce, even with a fresh signature", async () => {
  const b = await session();
  b.lockdown.observe("process-inspection-unavailable", true);
  b.lockdown.observe("process-inspection-unavailable", false);
  const first = b.authorization({ authorizationId: "reused", nonce: "c".repeat(32) });
  expect(await b.send(LOCKDOWN_IPC.resume, staffSigned(first))).toMatchObject({ ok: true });
  b.lockdown.observe("process-inspection-unavailable", true);
  b.lockdown.observe("process-inspection-unavailable", false);
  expect(await b.send(LOCKDOWN_IPC.resume, staffSigned(first))).toMatchObject({ ok: false, detail: "replayed" });
  expect(await b.resume({ authorizationId: "reused" })).toMatchObject({ ok: false, detail: "replayed" });
  expect(await b.resume({ nonce: "c".repeat(32) })).toMatchObject({ ok: false, detail: "replayed" });
  expect(await b.exit({ authorizationId: "reused" })).toMatchObject({ ok: false, detail: "replayed" });
  expect(await b.resume()).toMatchObject({ ok: true });
});

it("consumes a credential once when it is presented concurrently", async () => {
  const b = await session();
  b.lockdown.observe("process-inspection-unavailable", true);
  b.lockdown.observe("process-inspection-unavailable", false);
  const document = staffSigned(b.authorization());
  const results = await Promise.all([b.send(LOCKDOWN_IPC.resume, document), b.send(LOCKDOWN_IPC.resume, document), b.send(LOCKDOWN_IPC.resume, document)]);
  expect(results.filter(r => r.ok)).toHaveLength(1);
  expect(await b.state()).toMatchObject({ phase: "Active" });
});

it("ends restrictions on staff exit without claiming submission", async () => {
  const b = await session();
  b.lockdown.observe("process-inspection-unavailable", true);
  expect(await b.exit({ action: "resume" })).toMatchObject({ ok: false });
  expect(await b.exit({ reasons: ["process-inspection-unavailable"] })).toMatchObject({ ok: false });
  expect(await b.exit()).toMatchObject({ ok: true, state: { phase: "Released", reason: "staff-exit", canAnswer: false, staffChallenge: null, admission: { attemptId: "attempt-1" } } });
  expect(b.restricted()).toBe(false);
  expect(b.demo.state()).toMatchObject({ phase: "released" });
  expect(b.lockdown.observations().some(o => o.type === "verified-submission")).toBe(false);
  expect(await b.exit()).toMatchObject({ ok: false });
});

it("does not let resume reopen expired work", async () => {
  vi.useFakeTimers();
  try {
    const b = await session();
    b.lockdown.observe("process-inspection-unavailable", true);
    b.lockdown.observe("process-inspection-unavailable", false);
    b.setNow(1801000);
    await vi.advanceTimersByTimeAsync(1801000);
    expect(await b.state()).toMatchObject({ phase: "Suspended", suspensions: ["process-inspection-unavailable", "service-disconnected", "deadline-expired"] });
    expect(await b.resume({ issuedAt: 1801000, expiresAt: 1801000 + 60000 })).toMatchObject({ ok: true, state: { phase: "Suspended", canAnswer: false, suspensions: ["service-disconnected", "deadline-expired"], admission: { deadline: 1801000 } } });
  } finally { vi.useRealTimers(); }
});

it("requires fresh signed service time after the clock changes, then accepts offline credentials again", async () => {
  const b = await session();
  b.lockdown.observe("process-inspection-unavailable", true);
  b.lockdown.observe("process-inspection-unavailable", false);
  b.setNow(2000);
  b.skewWall(3_600_000);
  const document = staffSigned(b.authorization({ issuedAt: 2000, expiresAt: 302000 }));
  expect(await b.send(LOCKDOWN_IPC.resume, document)).toMatchObject({ ok: false, detail: "time-uncertain", retryable: true });
  // A signed status is bounded by the same wall-clock validity checks as other service evidence.
  expect(await b.status({ issuedAt: 2000, expiresAt: 62000, serverTime: 2000 })).toMatchObject({ ok: false });
  b.skewWall(0);
  expect(await b.send(LOCKDOWN_IPC.resume, document)).toMatchObject({ ok: false, detail: "time-uncertain" });
  expect(await b.status({ issuedAt: 2000, expiresAt: 62000, serverTime: 2000 })).toMatchObject({ ok: true });
  expect(await b.send(LOCKDOWN_IPC.resume, document)).toMatchObject({ ok: true, state: { phase: "Active" } });
});

it("rejects stale, regressing, wrong-challenge or shortened service status", async () => {
  const b = await session();
  b.setNow(100000);
  expect(await b.status({ serverTime: 90000, issuedAt: 90000, expiresAt: 150000 })).toMatchObject({ ok: false, detail: "expired" });
  expect(await b.status({ deadline: 1000 })).toMatchObject({ ok: false, detail: "wrong-binding" });
  expect(await b.status({ challenge: "f".repeat(64) })).toMatchObject({ ok: false, detail: "wrong-binding" });
  expect(await b.status({ attemptId: "attempt-2" })).toMatchObject({ ok: false });
  expect(await b.status()).toMatchObject({ ok: true });
  expect((await b.state()).admission!.deadline).toBe(1801000);
  expect(await b.status({ attemptState: "Submitted" })).toMatchObject({ ok: true, state: { phase: "Suspended", suspensions: ["submission-reconciliation"] } });
});

it("requires time anchoring after a monotonic regression and still allows demo emergency exit with no credential", async () => {
  const b = await session();
  b.lockdown.observe("process-inspection-unavailable", true);
  b.setNow(500);
  expect(await b.exit({ issuedAt: 500, expiresAt: 5000 })).toMatchObject({ ok: false, detail: "time-uncertain" });
  expect(await b.send(LOCKDOWN_IPC.exit, undefined as never)).toMatchObject({ ok: false });
  expect(await b.invoke(LOCKDOWN_IPC.exit, { requestId: randomUUID(), lockdownId: b.s.lockdownId })).toMatchObject({ ok: true, state: { phase: "Released", reason: "emergency-exit" } });
  expect(b.restricted()).toBe(false);
});

it("sanitizes authorization failures and keeps credential content out of results and observations", async () => {
  const b = await session();
  const forged = staffSigned(b.authorization(), "staff-authorization", "staff-test", privateKey);
  const result = await b.send(LOCKDOWN_IPC.resume, forged);
  expect(result).toEqual({ ok: false, error: "DENIED", retryable: false, detail: "invalid-state" });
  b.lockdown.observe("process-inspection-unavailable", true);
  const bad = await b.send(LOCKDOWN_IPC.resume, forged);
  expect(bad).toEqual({ ok: false, error: "DENIED", retryable: false, detail: "invalid-authorization" });
  const logged = JSON.stringify(b.lockdown.observations()) + JSON.stringify(bad);
  for (const secret of [forged.payload, forged.signature, b.s.deviceChallenge!]) expect(logged).not.toContain(secret);
  expect(b.lockdown.observations().some(o => o.type === "staff-authorization-denied:invalid-authorization")).toBe(true);
});

it("exposes staff operations only through authorized frames with a rolling budget that leaves emergency exit open", async () => {
  const b = await session();
  b.lockdown.observe("process-inspection-unavailable", true);
  const child = { ...b.event, senderFrame: { url: b.frame.url } } as IpcMainInvokeEvent;
  expect(await handlers.get(LOCKDOWN_IPC.resume)!(child, { requestId: randomUUID(), lockdownId: b.s.lockdownId, document: staffSigned(b.authorization()) })).toMatchObject({ ok: false, error: "DENIED" });
  expect(await b.send(LOCKDOWN_IPC.resume, { keyId: "staff-test", payload: "x".repeat(25000), signature: "x" })).toMatchObject({ ok: false });
  const results: LockdownResult[] = [];
  for (let i = 0; i < 9; i++) results.push(await b.exit({ issuedAt: 1, expiresAt: 2 }));
  expect(results.at(-1)).toEqual({ ok: false, error: "DENIED", retryable: false });
  expect(await b.invoke(LOCKDOWN_IPC.exit, { requestId: randomUUID(), lockdownId: b.s.lockdownId })).toMatchObject({ ok: true, state: { phase: "Released" } });
  expect([...handlers.keys()].filter(name => /observe|violation|suspend/.test(name))).toEqual([]);
});

it("round-trips the staff transfer token format", () => {
  const envelope = staffSigned({ a: 1 });
  expect(decodeStaffToken(encodeStaffToken(envelope))).toEqual(envelope);
  expect(() => decodeStaffToken("LA-STAFF1." + "A".repeat(3000))).toThrow();
  expect(() => decodeStaffToken("garbage")).toThrow();
});

it("accepts what the development staff tool issues from the published challenge, and only once", async () => {
  const b = await session();
  b.lockdown.observe("process-inspection-unavailable", true);
  b.lockdown.observe("process-inspection-unavailable", false);
  const challenge = (await b.state()).staffChallenge!;
  const token = execFileSync("node", ["fixtures/staff-issuer/issue.mjs", challenge, "resume", "60", "1000"], { encoding: "utf8" }).trim();
  const document = decodeStaffToken(token);
  expect(await b.send(LOCKDOWN_IPC.resume, document)).toMatchObject({ ok: true, state: { phase: "Active" } });
  expect(await b.send(LOCKDOWN_IPC.resume, document)).toMatchObject({ ok: false });
});

it("without staff trust material publishes no challenge, refuses every staff document and leaves emergency exit to preserve the attempt", async () => {
  const b = await session({});
  b.lockdown.observe("process-inspection-unavailable", true);
  const suspended = await b.state();
  expect(suspended).toMatchObject({ phase: "Suspended", canAnswer: false, staffChallenge: null });
  b.lockdown.observe("process-inspection-unavailable", false);
  expect(await b.resume()).toMatchObject({ ok: false, error: "DENIED", detail: "invalid-authorization" });
  expect(await b.exit()).toMatchObject({ ok: false, error: "DENIED", detail: "invalid-authorization" });
  expect(await b.state()).toMatchObject({ phase: "Suspended", canAnswer: false });
  expect(await b.invoke(LOCKDOWN_IPC.exit, { requestId: randomUUID(), lockdownId: b.s.lockdownId })).toMatchObject({ ok: true, state: { phase: "Released", reason: "emergency-exit", canAnswer: false, admission: { attemptId: "attempt-1", deadline: 1801000 } } });
  expect(b.restricted()).toBe(false);
});
