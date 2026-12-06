// @vitest-environment node
import { randomUUID } from "node:crypto";
import { expect, it, vi } from "vitest";
import type { IpcMainInvokeEvent } from "electron";
import { capabilities, PREFLIGHT_IPC, type Observation } from "@shared/contracts/preflight";
import { LOCKDOWN_IPC } from "@shared/contracts/lockdown";
import type { AttemptReceipt } from "@shared/domain/attempt";
import { AdmissionRefused, type AdmissionSource, type AdmittedAttempt, type AttemptIdentity, type AttemptReceiptRead } from "./admission-source";

const handlers = vi.hoisted(() => new Map<string, (e: IpcMainInvokeEvent, ...args: unknown[]) => unknown>());
vi.mock("electron", () => ({ ipcMain: { handle: (n: string, h: (e: IpcMainInvokeEvent, ...a: unknown[]) => unknown) => handlers.set(n, h), on: () => {} } }));
import { createBridge } from "./test-bridge";

const identity = { scheduleId: "11111111-1111-4111-8111-111111111111", enrollmentId: "22222222-2222-4222-8222-222222222222", candidateId: "33333333-3333-4333-8333-333333333333" };
const attemptId = "44444444-4444-4444-8444-444444444444";
const deadlineIso = new Date(1_801_000).toISOString();
const admitted = (overrides: Partial<AdmittedAttempt> = {}): AdmittedAttempt => ({ ...identity, attemptId, deadline: 1_801_000, serverTime: 1000, status: "Active", ...overrides });
const receipt = (overrides: Partial<AttemptReceipt> = {}): AttemptReceipt => ({
  receiptId: "66666666-6666-4666-8666-666666666666", attemptId, status: "Submitted", reason: "Student",
  submittedAt: new Date(1_500_000).toISOString(), finalizedAt: new Date(1_500_100).toISOString(), deadlineAt: deadlineIso,
  answerRevisions: [], answerDigest: "a".repeat(64), digestVersion: 1, ...overrides,
});
const finished = (overrides: Partial<AttemptReceiptRead> = {}): AttemptReceiptRead => ({ ...admitted({ status: "Submitted" }), receipt: receipt(), ...overrides });

const ready: Observation = { status: "pass", detail: "ok" };
function source(read: () => Promise<AttemptReceiptRead>): AdmissionSource & { receipt: ReturnType<typeof vi.fn>; admit: ReturnType<typeof vi.fn> } {
  return { admit: vi.fn(async () => admitted()), attempt: vi.fn(async (): Promise<AttemptIdentity> => admitted()), receipt: vi.fn(() => read()), identify: async () => { throw new AdmissionRefused("unauthorized"); } };
}
async function entered(read: () => Promise<AttemptReceiptRead>) {
  const backend = source(read);
  const b = await createBridge(handlers, { schedule: { identity, admission: backend }, observe: async () => Object.fromEntries(capabilities.map(id => [id, ready])) });
  await b.enter();
  const s = await b.state();
  const confirm = () => b.invoke(LOCKDOWN_IPC.confirmSubmission, { requestId: randomUUID(), lockdownId: s.lockdownId });
  return { b, backend, s, confirm };
}

it("main fetches the persisted receipt itself and releases with the verified-submission outcome", async () => {
  const { b, backend, confirm } = await entered(async () => finished());
  expect(await confirm()).toMatchObject({ ok: true, state: { phase: "Released", reason: "verified-submission", canAnswer: false } });
  expect(backend.receipt).toHaveBeenCalledWith(identity.scheduleId, expect.anything());
  expect(b.restricted()).toBe(false);
});

it("accepts a receipt finalized by the backend deadline", async () => {
  const { confirm } = await entered(async () => finished({ receipt: receipt({ reason: "Deadline", submittedAt: deadlineIso, finalizedAt: new Date(1_801_100).toISOString() }) }));
  expect(await confirm()).toMatchObject({ ok: true, state: { phase: "Released", reason: "verified-submission" } });
});

it("keeps restrictions on an unfinished attempt and on an attempt without a receipt", async () => {
  for (const read of [async () => finished({ status: "Active", receipt: null }), async () => finished({ receipt: null })]) {
    const { b, confirm } = await entered(read);
    expect(await confirm()).toMatchObject({ ok: false });
    expect(await b.state()).toMatchObject({ phase: "Active", canAnswer: true });
    expect(b.restricted()).toBe(true);
    handlers.clear();
  }
});

it.each([
  ["another attempt", () => finished({ attemptId: "55555555-5555-4555-8555-555555555555" })],
  ["a receipt for another attempt", () => finished({ receipt: receipt({ attemptId: "55555555-5555-4555-8555-555555555555" }) })],
  ["another schedule", () => finished({ scheduleId: "99999999-9999-4999-8999-999999999999" })],
  ["another enrollment", () => finished({ enrollmentId: "99999999-9999-4999-8999-999999999999" })],
  ["another candidate", () => finished({ candidateId: "99999999-9999-4999-8999-999999999999" })],
  ["an earlier deadline than the admitted one", () => finished({ receipt: receipt({ deadlineAt: new Date(1_000_000).toISOString() }) })],
  ["a student receipt submitted after the deadline", () => finished({ receipt: receipt({ submittedAt: new Date(1_900_000).toISOString(), finalizedAt: new Date(1_900_100).toISOString() }) })],
  ["a deadline receipt not submitted at the deadline", () => finished({ receipt: receipt({ reason: "Deadline" }) })],
  ["a receipt finalized before it was submitted", () => finished({ receipt: receipt({ finalizedAt: new Date(1_400_000).toISOString() }) })],
])("rejects %s and keeps the lockdown", async (_name, read) => {
  const { b, confirm } = await entered(async () => read());
  expect(await confirm()).toMatchObject({ ok: false });
  expect(await b.state()).toMatchObject({ phase: "Active" });
  expect(b.restricted()).toBe(true);
});

it("keeps the lockdown when the response is lost and lets the student retry", async () => {
  let attempts = 0;
  const { b, confirm } = await entered(async () => { if (attempts++ === 0) throw new AdmissionRefused("unavailable"); return finished(); });
  expect(await confirm()).toMatchObject({ ok: false });
  expect(await b.state()).toMatchObject({ phase: "Active" });
  expect(await confirm()).toMatchObject({ ok: true, state: { phase: "Released", reason: "verified-submission" } });
});

it("repeated release reads the receipt once and never replaces it", async () => {
  const { backend, confirm } = await entered(async () => finished());
  const first = await Promise.all([confirm(), confirm()]);
  expect(first.every(r => (r as { ok: boolean }).ok)).toBe(true);
  expect(await confirm()).toMatchObject({ ok: true, state: { phase: "Released", reason: "verified-submission" } });
  expect(backend.receipt).toHaveBeenCalledTimes(1);
  expect(backend.admit).toHaveBeenCalledTimes(1);
});

it("a receipt read that returns after an emergency exit cannot change the outcome", async () => {
  let finish!: (value: AttemptReceiptRead) => void;
  const { b, s, confirm } = await entered(() => new Promise(resolve => { finish = resolve; }));
  const pending = confirm();
  await vi.waitFor(() => expect(finish).toBeDefined());
  await b.invoke(LOCKDOWN_IPC.exit, { requestId: randomUUID(), lockdownId: s.lockdownId });
  finish(finished());
  await pending;
  expect(await b.state()).toMatchObject({ phase: "Released", reason: "emergency-exit" });
});

it("a receipt, a local expiry and a forced exit each have their own outcome", async () => {
  const receiptOutcome = await entered(async () => finished());
  await receiptOutcome.confirm();
  expect(await receiptOutcome.b.state()).toMatchObject({ phase: "Released", reason: "verified-submission" });

  handlers.clear();
  vi.useFakeTimers();
  try {
    const expiry = await entered(async () => finished({ status: "Active", receipt: null }));
    await vi.advanceTimersByTimeAsync(1_801_000);
    // Local expiry only stops editing; it is neither a release nor a submission claim.
    expect(await expiry.b.state()).toMatchObject({ phase: "Suspended", reason: "deadline-expired", canAnswer: false });
    expect(expiry.b.restricted()).toBe(true);
  } finally { vi.useRealTimers(); }

  handlers.clear();
  const forced = await entered(async () => finished());
  await forced.b.invoke(LOCKDOWN_IPC.exit, { requestId: randomUUID(), lockdownId: forced.s.lockdownId });
  expect(await forced.b.state()).toMatchObject({ phase: "Released", reason: "emergency-exit" });
});

it("refuses a relayed receipt for a schedule admission", async () => {
  const { b, s } = await entered(async () => finished({ status: "Active", receipt: null }));
  expect(await b.invoke(LOCKDOWN_IPC.confirmSubmission, { requestId: randomUUID(), lockdownId: s.lockdownId, receipt: receipt() })).toMatchObject({ ok: false });
  expect(await b.state()).toMatchObject({ phase: "Active", canAnswer: true });
});

async function prepareNext(b: Awaited<ReturnType<typeof entered>>["b"]) {
  const reviewed = await b.invoke(PREFLIGHT_IPC.prepareSchedule, { scheduleId: identity.scheduleId }) as { ok: boolean; preflight?: { preflightId: string } };
  return reviewed;
}

it("a verified submission lets the next exam start without restarting the app", async () => {
  const { b, backend, s, confirm } = await entered(async () => finished());
  await confirm();
  // The finished outcome stays readable, and repeated confirmation is still answered from it, until the next exam starts.
  expect(await confirm()).toMatchObject({ ok: true, state: { phase: "Released", reason: "verified-submission" } });
  const firstLease = b.demo.state().sessionId;
  const reviewed = await prepareNext(b);
  expect(reviewed).toMatchObject({ ok: true });
  expect(await b.state()).toMatchObject({ phase: "Idle", admission: null, lockdownId: null, reason: null });
  expect(b.demo.state()).toMatchObject({ phase: "idle", reason: null });
  const next = await b.invoke(LOCKDOWN_IPC.entry, { requestId: randomUUID(), preflightId: reviewed.preflight!.preflightId });
  expect(next).toMatchObject({ ok: true, state: { phase: "Active", canAnswer: true } });
  const after = await b.state();
  expect(after.lockdownId).not.toBe(s.lockdownId);
  expect(b.demo.state()).toMatchObject({ phase: "active" });
  expect(b.demo.state().sessionId).not.toBe(firstLease);
  expect(b.restricted()).toBe(true);
  expect(backend.admit).toHaveBeenCalledTimes(2);
});

it("an emergency exit still needs a restart before the next exam", async () => {
  const { b, s } = await entered(async () => finished());
  await b.invoke(LOCKDOWN_IPC.exit, { requestId: randomUUID(), lockdownId: s.lockdownId });
  await expect(prepareNext(b)).rejects.toThrow("Existing restriction session must be recovered");
  expect(await b.state()).toMatchObject({ phase: "Released", reason: "emergency-exit" });
  expect(b.demo.state()).toMatchObject({ phase: "released", reason: "emergency-exit" });
});
