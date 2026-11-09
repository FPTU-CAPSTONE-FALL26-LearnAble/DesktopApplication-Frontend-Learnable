// @vitest-environment node
import { readFileSync } from "node:fs";
import { randomUUID, sign } from "node:crypto";
import { expect, it, vi } from "vitest";
import type { BrowserWindow, IpcMainInvokeEvent } from "electron";
import { capabilities, PREFLIGHT_IPC } from "@shared/contracts/preflight";
import { LOCKDOWN_IPC, type LockdownResult, type LockdownState } from "@shared/contracts/lockdown";
import { createPreflight } from "../preflight/coordinator";
import { registerPreflightHandlers } from "../preflight/ipc";
import { createDemoRecovery } from "../demo-recovery/coordinator";
import { createLockdown } from "./coordinator";
import { registerLockdownHandlers } from "./ipc";

const handlers = vi.hoisted(() => new Map<string, (e: IpcMainInvokeEvent, ...args: unknown[]) => unknown>());
const subscriptions = vi.hoisted(() => new Map<string, (e: IpcMainInvokeEvent) => unknown>());
vi.mock("electron", () => ({ ipcMain: { handle: (n: string, h: (e: IpcMainInvokeEvent, ...a: unknown[]) => unknown) => handlers.set(n, h), on: (n: string, h: (e: IpcMainInvokeEvent) => unknown) => subscriptions.set(n, h) } }));
const keys = { test: readFileSync("fixtures/policy-service/public.pem", "utf8") };
const privateKey = readFileSync("fixtures/policy-service/private.pem", "utf8");
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object") return `{${Object.keys(value).sort().map(k => `${JSON.stringify(k)}:${canonical((value as Record<string, unknown>)[k])}`).join(",")}}`;
  return JSON.stringify(value);
}
function signed(value: unknown, purpose: string) {
  const payload = canonical(value);
  return { keyId: "test", payload, signature: sign(null, Buffer.from(`LearnAble/${purpose}/v1\ntest\n${payload}`), privateKey).toString("base64") };
}
async function bridge(options: { acquireFails?: boolean; recoveryFails?: boolean; rendererUrl?: string } = {}) {
  const scope = { examId: "exam-1", candidateId: "student-1" };
  const policy = { ...scope, schemaVersion: 1, purpose: "exam-policy", policyId: "policy-1", version: 1, issuedAt: 1000, expiresAt: 61000, challenge: "a".repeat(64), profile: "demo", navigation: { app: [], resources: [], api: [], media: [], authentication: [] }, capabilities: capabilities.map(id => ({ id, required: false })), forbiddenApplications: [], approvedAssistiveTools: ["nvda.exe"], clipboard: { clearOnEntry: false, allowCopy: true, allowPaste: true, accommodation: "" }, exit: { staffAuthorizationRequired: true, emergencyDemoExit: true, maxDemoSeconds: 300 } };
  let now = 1000, restricted = false;
  const demo = createDemoRecovery({ now: () => now, registerEscape: () => !options.recoveryFails, unregisterEscape() {}, launch: async () => ({ release() {} }) });
  const preflight = createPreflight({ keys, now: () => now, observe: async () => ({}) });
  const signals = { fail: () => {}, focus: (_focused: boolean) => {} };
  const lockdown = createLockdown({ preflight, demo, keys, now: () => now, monotonicNow: () => now, acquire: async (failed, focused) => { if (options.acquireFails) throw new Error("Window acquisition failed"); signals.fail = failed; signals.focus = focused; restricted = true; return () => { restricted = false; }; } });
  const rendererUrl = options.rendererUrl ?? "file:///app/index.html";
  const frame = { url: `${rendererUrl}#/exam`, send: vi.fn() };
  const contents = { mainFrame: frame, send: vi.fn(), isDestroyed: () => false };
  const event = { sender: contents, senderFrame: frame } as unknown as IpcMainInvokeEvent;
  const window = { isDestroyed: () => false, webContents: contents } as unknown as BrowserWindow;
  registerPreflightHandlers(preflight, () => window, rendererUrl, () => lockdown.state().phase === "Idle");
  registerLockdownHandlers(lockdown, () => window, rendererUrl);
  const invoke = async (channel: string, ...args: unknown[]) => handlers.get(channel)!(event, ...args);
  const prepared = await invoke(PREFLIGHT_IPC.prepare, scope, signed(policy, "exam-policy")) as { preflightId: string };
  const request = { requestId: randomUUID(), preflightId: prepared.preflightId };
  const enter = () => invoke(LOCKDOWN_IPC.entry, request) as Promise<LockdownResult>;
  const state = () => invoke(LOCKDOWN_IPC.state) as Promise<LockdownState>;
  const evidence = (s: LockdownState, override: Record<string, unknown> = {}) => signed({ ...scope, schemaVersion: 1, purpose: "exam-admission", sessionId: "session-1", attemptId: "attempt-1", lockdownId: s.lockdownId, deviceChallenge: s.deviceChallenge, policyChallenge: s.policyChallenge, policyId: "policy-1", policyVersion: 1, issuedAt: 1000, expiresAt: 61000, serverTime: 1000, deadline: 1801000, ...override }, "exam-admission");
  return { invoke, enter, state, evidence, event, frame, lockdown, demo, request, signals, restricted: () => restricted, setNow: (n: number) => { now = n; } };
}
it.each(["http://student@localhost:5173/index.html", "http://student:secret@localhost:5173/index.html", "http://localhost:5173/index.html?changed=true", "invalid-url"])("denies an untrusted lockdown document: %s", async url => {
  const b = await bridge({ rendererUrl: "http://localhost:5173/index.html" });
  b.frame.url = url;
  expect(await b.enter()).toMatchObject({ ok: false, error: "DENIED" });
});
it.each(["wrong-purpose", "noncanonical"])("rejects correctly signed admission envelopes with %s encoding", async attack => {
  const b = await bridge(); await b.enter(); const s = await b.state();
  const document = b.evidence(s);
  if (attack === "noncanonical") document.payload = JSON.stringify(JSON.parse(document.payload), null, 2);
  const purpose = attack === "wrong-purpose" ? "exam-policy" : "exam-admission";
  document.signature = sign(null, Buffer.from(`LearnAble/${purpose}/v1\ntest\n${document.payload}`), privateKey).toString("base64");
  expect(await b.invoke(LOCKDOWN_IPC.admission, { requestId: randomUUID(), lockdownId: s.lockdownId, document })).toMatchObject({ ok: false });
  expect(await b.state()).toMatchObject({ phase: "Released", canAnswer: false, admission: null });
  expect(b.restricted()).toBe(false);
});
it("arms before admission, accepts only signed authority, and releases without asserting submission", async () => {
  const b = await bridge();
  expect(await b.state()).toMatchObject({ phase: "Idle", canAnswer: false });
  await b.enter();
  const s = await b.state();
  expect(s).toMatchObject({ phase: "Admitting", canAnswer: false });
  expect(b.restricted()).toBe(true);
  await expect(b.invoke(PREFLIGHT_IPC.prepare, { examId: "other", candidateId: "other" }, {})).rejects.toThrow("Existing restriction session");
  expect(await b.invoke(LOCKDOWN_IPC.admission, { requestId: randomUUID(), lockdownId: s.lockdownId, document: b.evidence(s) })).toMatchObject({ ok: true, state: { phase: "Active", canAnswer: true, admission: { attemptId: "attempt-1" } } });
  await b.invoke(LOCKDOWN_IPC.exit, { requestId: randomUUID(), lockdownId: s.lockdownId });
  expect(await b.state()).toMatchObject({ phase: "Released", canAnswer: false, admission: { attemptId: "attempt-1" } });
  expect(b.restricted()).toBe(false);
});
it("coalesces entry retries and cannot reset a released demo lease", async () => {
  const b = await bridge();
  await Promise.all([b.enter(), b.enter()]);
  const s = await b.state();
  b.demo.exit(b.demo.state().sessionId);
  expect(await b.enter()).toMatchObject({ ok: true, state: { phase: "Released", lockdownId: s.lockdownId, demoDeadline: s.demoDeadline } });
  expect(b.restricted()).toBe(false);
  expect(await b.invoke(LOCKDOWN_IPC.entry, { ...b.request, preflightId: randomUUID() })).toMatchObject({ ok: false });
});
it.each([{ examId: "other" }, { candidateId: "other" }, { policyVersion: 2 }, { policyId: "other" }, { lockdownId: randomUUID() }, { deviceChallenge: "b".repeat(64) }, { policyChallenge: "b".repeat(64) }, { purpose: "submission" }, { schemaVersion: 2 }, { deadline: 999 }, { expiresAt: 999 }, { issuedAt: 1001 }, { serverTime: 999 }])("rejects signed admission with invalid binding/time: %j", async attack => {
  const b = await bridge(); await b.enter(); const s = await b.state();
  expect(await b.invoke(LOCKDOWN_IPC.admission, { requestId: randomUUID(), lockdownId: s.lockdownId, document: b.evidence(s, attack) })).toMatchObject({ ok: false });
  expect(await b.state()).toMatchObject({ phase: "Released", canAnswer: false, admission: null });
  expect(b.restricted()).toBe(false);
});
it("rejects tampering and malformed bridge messages and cannot authorize an old document", async () => {
  const b = await bridge();
  const handler = handlers.get(LOCKDOWN_IPC.entry)!;
  for (const event of [{ ...b.event, sender: {} }, { ...b.event, senderFrame: { url: b.frame.url } }]) {
    expect(await handler(event as IpcMainInvokeEvent, b.request)).toMatchObject({ ok: false, error: "DENIED" });
  }
  b.frame.url = "file:///other/index.html";
  expect(await b.enter()).toMatchObject({ ok: false });
  b.frame.url = "file:///app/index.html";
  for (const payload of [{ ...b.request, extra: true }, { ...b.request, requestId: "x".repeat(100000) }, true]) expect(await b.invoke(LOCKDOWN_IPC.entry, payload)).toMatchObject({ ok: false });
  await b.enter(); const s = await b.state();
  const document = b.evidence(s);
  document.payload = document.payload.replace("attempt-1", "forged");
  expect(await b.invoke(LOCKDOWN_IPC.admission, { requestId: randomUUID(), lockdownId: s.lockdownId, document })).toMatchObject({ ok: false });
  expect(b.restricted()).toBe(false);
});
it("ambiguous admission releases controls, retains reconciliation identity and refuses a new attempt", async () => {
  const b = await bridge(); await b.enter(); const s = await b.state();
  await b.invoke(LOCKDOWN_IPC.failed, { requestId: randomUUID(), lockdownId: s.lockdownId });
  expect(await b.state()).toMatchObject({ phase: "Released", lockdownId: s.lockdownId, reason: "admission-unconfirmed-reconcile-required", canAnswer: false });
  expect(await b.invoke(LOCKDOWN_IPC.entry, { requestId: randomUUID(), preflightId: randomUUID() })).toMatchObject({ ok: false });
  expect(b.restricted()).toBe(false);
});
it.each([{ acquireFails: true }, { recoveryFails: true }])("unavailable required window/recovery controls prevent admission: %j", async options => {
  const b = await bridge(options); await b.enter();
  expect(await b.state()).toMatchObject({ phase: "Released", canAnswer: false, admission: null });
  expect(b.restricted()).toBe(false);
});
it("focus loss remains an observation, but required-control failure suspends the same attempt", async () => {
  const b = await bridge(); await b.enter(); const s = await b.state();
  await b.invoke(LOCKDOWN_IPC.admission, { requestId: randomUUID(), lockdownId: s.lockdownId, document: b.evidence(s) });
  b.signals.focus(false);
  expect(await b.state()).toMatchObject({ phase: "Active", canAnswer: true, reason: null });
  expect(b.lockdown.observations().at(-1)).toMatchObject({ type: "focus-lost-observation" });
  b.setNow(1100);
  b.signals.focus(true); b.signals.fail();
  expect(b.lockdown.observations().at(-1)).toMatchObject({ type: "required-window-control-failed", elapsedMs: 100, source: "main" });
  expect(await b.state()).toMatchObject({ phase: "Suspended", canAnswer: false, admission: { attemptId: "attempt-1", deadline: 1801000 } });
  b.signals.focus(true);
  expect(await b.state()).toMatchObject({ phase: "Suspended", reason: "required-window-control-failed" });
  expect(await b.invoke(LOCKDOWN_IPC.admission, { requestId: randomUUID(), lockdownId: s.lockdownId, document: b.evidence(s) })).toMatchObject({ ok: false });
  b.demo.exit(b.demo.state().sessionId);
  expect(b.restricted()).toBe(false);
});
it("state subscriptions target the authorized main frame and stop delivering after removal", async () => {
  const b = await bridge(); await b.enter(); const s = await b.state();
  subscriptions.get(LOCKDOWN_IPC.subscribe)!({ ...b.event, sender: {} } as IpcMainInvokeEvent);
  b.signals.focus(false);
  expect(b.frame.send).not.toHaveBeenCalled();
  subscriptions.get(LOCKDOWN_IPC.subscribe)!(b.event);
  await b.invoke(LOCKDOWN_IPC.admission, { requestId: randomUUID(), lockdownId: s.lockdownId, document: b.evidence(s) });
  expect(b.frame.send).toHaveBeenLastCalledWith(LOCKDOWN_IPC.changed, expect.objectContaining({ phase: "Active", canAnswer: true }));
  subscriptions.get(LOCKDOWN_IPC.unsubscribe)!(b.event);
  const delivered = b.frame.send.mock.calls.length;
  b.signals.focus(false); b.signals.fail();
  expect(b.frame.send).toHaveBeenCalledTimes(delivered);
});
it("bounded admission timeout releases when a renderer never supplies evidence", async () => {
  vi.useFakeTimers();
  try {
    const b = await bridge(); await b.enter();
    await vi.advanceTimersByTimeAsync(15000);
    expect(await b.state()).toMatchObject({ phase: "Released", canAnswer: false, reason: "admission-timeout" });
    expect(b.restricted()).toBe(false);
  } finally { vi.useRealTimers(); }
});
it("releases only for a signed receipt bound to this admission and cleans up once", async () => {
  const b = await bridge();
  await b.enter();
  const s = await b.state();
  await b.invoke(LOCKDOWN_IPC.admission, { requestId: randomUUID(), lockdownId: s.lockdownId, document: b.evidence(s) });
  const { schemaVersion, examId, candidateId, attemptId, sessionId, lockdownId, deviceChallenge,
    policyChallenge, policyId, policyVersion, deadline } = (await b.state()).admission!;
  const receipt = { schemaVersion, purpose: "exam-submission", examId, candidateId, attemptId, sessionId,
    lockdownId, deviceChallenge, policyChallenge, policyId, policyVersion, deadline,
    receiptId: "receipt-1", status: "Submitted", reason: "Student", submittedAt: 1100, finalizedAt: 1100,
    issuedAt: 1100, expiresAt: 61100 };
  b.setNow(1100);
  const present = (document: unknown) => b.invoke(LOCKDOWN_IPC.submission, { requestId: randomUUID(), lockdownId, document });
  const valid = signed(receipt, "exam-submission");
  for (const document of [true, receipt, { ...valid, payload: valid.payload.replace("receipt-1", "fake") },
    { ...valid, keyId: "untrusted" }, signed(receipt, "exam-admission"),
    ...[{ attemptId: "other" }, { candidateId: "other" }, { examId: "other" }, { sessionId: "other" },
      { lockdownId: randomUUID() }, { policyVersion: 2 }, { policyId: "other" }, { deviceChallenge: "b".repeat(64) },
      { policyChallenge: "b".repeat(64) }, { schemaVersion: 2 }, { expiresAt: 1100 }, { reason: "Deadline" }]
      .map(change => signed({ ...receipt, ...change }, "exam-submission"))]) {
    expect(await present(document)).toMatchObject({ ok: false });
    expect(b.restricted()).toBe(true);
  }
  const childFrame = { ...b.event, senderFrame: { url: b.frame.url } } as IpcMainInvokeEvent;
  expect(await handlers.get(LOCKDOWN_IPC.submission)!(childFrame, { requestId: randomUUID(), lockdownId, document: valid }))
    .toMatchObject({ ok: false, error: "DENIED" });
  expect(await present(valid)).toMatchObject({ ok: true, state: { phase: "Released", reason: "verified-submission", canAnswer: false } });
  expect(await present(valid)).toMatchObject({ ok: true });
  expect(b.restricted()).toBe(false);
  expect(b.demo.state()).toMatchObject({ phase: "released", reason: "lease-closed" });
  expect(b.lockdown.observations().filter(o => o.type === "verified-submission")).toHaveLength(1);
});

it("closes editing at expiry and keeps emergency release separate from late receipt evidence", async () => {
  vi.useFakeTimers();
  try {
    const b = await bridge();
    await b.enter();
    const state = await b.state();
    await b.invoke(LOCKDOWN_IPC.admission, { requestId: randomUUID(), lockdownId: state.lockdownId, document: b.evidence(state, { deadline: 1100 }) });
    b.setNow(1100);
    await vi.advanceTimersByTimeAsync(100);
    expect(await b.state()).toMatchObject({ phase: "Suspended", canAnswer: false, reason: "deadline-expired" });
    expect(b.restricted()).toBe(true);
    const { purpose: _purpose, serverTime: _serverTime, ...admission } = (await b.state()).admission!;
    const document = signed({ ...admission, purpose: "exam-submission", receiptId: "late-receipt", status: "Submitted",
      reason: "Deadline", submittedAt: 1100, finalizedAt: 1100, issuedAt: 1100 }, "exam-submission");
    await b.invoke(LOCKDOWN_IPC.exit, { requestId: randomUUID(), lockdownId: state.lockdownId });
    expect(await b.invoke(LOCKDOWN_IPC.submission, { requestId: randomUUID(), lockdownId: state.lockdownId, document }))
      .toMatchObject({ ok: false });
    expect(await b.state()).toMatchObject({ phase: "Released", canAnswer: false, reason: "emergency-exit" });
    expect(b.restricted()).toBe(false);
  } finally { vi.useRealTimers(); }
});

it("keeps emergency release available after the signed receipt request budget is exhausted", async () => {
  const b = await bridge();
  await b.enter();
  const s = await b.state();
  await b.invoke(LOCKDOWN_IPC.admission, { requestId: randomUUID(), lockdownId: s.lockdownId, document: b.evidence(s) });
  const forged = { ...b.evidence(s), keyId: "unknown" };
  for (let i = 0; i < 33; i++) {
    const result = await b.invoke(LOCKDOWN_IPC.submission, { requestId: randomUUID(), lockdownId: s.lockdownId, document: forged });
    expect(result).toMatchObject({ ok: false, error: i < 32 ? "UNAVAILABLE" : "DENIED" });
  }
  expect(await b.invoke(LOCKDOWN_IPC.exit, { requestId: randomUUID(), lockdownId: s.lockdownId }))
    .toMatchObject({ ok: true, state: { phase: "Released", reason: "emergency-exit", canAnswer: false } });
  expect(b.restricted()).toBe(false);
});
