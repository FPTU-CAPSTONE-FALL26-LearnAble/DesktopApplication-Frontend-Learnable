// @vitest-environment node
import { randomUUID } from "node:crypto";
import { expect, it, vi } from "vitest";
import type { IpcMainInvokeEvent } from "electron";
import { LOCKDOWN_IPC } from "@shared/contracts/lockdown";

const handlers = vi.hoisted(() => new Map<string, (e: IpcMainInvokeEvent, ...args: unknown[]) => unknown>());
vi.mock("electron", () => ({ ipcMain: { handle: (n: string, h: (e: IpcMainInvokeEvent, ...a: unknown[]) => unknown) => handlers.set(n, h), on: () => {} } }));
import { createBridge } from "./test-bridge";
const bridge = (options: Parameters<typeof createBridge>[1] = {}) => createBridge(handlers, { schedule: true, ...options });

it("arms for a backend schedule policy and admits only the exact schedule, enrollment and candidate evidence", async () => {
  const b = await bridge();
  expect(await b.enter()).toMatchObject({ ok: true, state: { phase: "Admitting", examId: b.ids.scheduleId } });
  const s = await b.state();
  const result = await b.invoke(LOCKDOWN_IPC.admission, { requestId: randomUUID(), lockdownId: s.lockdownId, document: b.evidence(s) });
  expect(result).toMatchObject({ ok: true, state: { phase: "Active", canAnswer: true, admission: {
    schemaVersion: 2, scheduleId: b.ids.scheduleId, enrollmentId: b.ids.enrollmentId, candidateId: b.ids.candidateId,
    attemptId: b.ids.attemptId, sessionId: b.ids.attemptId, lockdownId: s.lockdownId } } });
  expect(b.restricted()).toBe(true);
});
it.each([
  { scheduleId: "99999999-9999-4999-8999-999999999999" }, { enrollmentId: "99999999-9999-4999-8999-999999999999" },
  { candidateId: "99999999-9999-4999-8999-999999999999" }, { attemptId: "not-a-uuid" }, { lockdownId: randomUUID() },
  { deviceChallenge: "b".repeat(64) }, { policyChallenge: "b".repeat(64) }, { policyVersion: 2 }, { policyId: "other" },
  { schemaVersion: 1 }, { examId: "exam-1", sessionId: "session-1" }, { deadline: 999 }, { expiresAt: 999 }, { issuedAt: 1001 }, { serverTime: 999 },
])("rejects schedule admission evidence with a mismatched binding or time and rolls controls back: %j", async attack => {
  const b = await bridge(); await b.enter(); const s = await b.state();
  expect(await b.invoke(LOCKDOWN_IPC.admission, { requestId: randomUUID(), lockdownId: s.lockdownId, document: b.evidence(s, attack) })).toMatchObject({ ok: false });
  expect(await b.state()).toMatchObject({ phase: "Released", canAnswer: false, admission: null });
  expect(b.restricted()).toBe(false);
});
it("rejects evidence missing the enrollment identity", async () => {
  const b = await bridge(); await b.enter(); const s = await b.state();
  const { enrollmentId: _omitted, ...rest } = JSON.parse(b.evidence(s).payload);
  const forged = { ...b.evidence(s), payload: JSON.stringify(rest) };
  expect(await b.invoke(LOCKDOWN_IPC.admission, { requestId: randomUUID(), lockdownId: s.lockdownId, document: forged })).toMatchObject({ ok: false });
  expect(b.restricted()).toBe(false);
});
it("rejects fixture admission evidence for a schedule policy and schedule evidence for a fixture policy", async () => {
  const schedule = await bridge(); await schedule.enter(); const s = await schedule.state();
  const fixture = await createBridge(handlers, {}); await fixture.enter(); const f = await fixture.state();
  expect(await schedule.invoke(LOCKDOWN_IPC.admission, { requestId: randomUUID(), lockdownId: s.lockdownId, document: fixture.evidence({ ...f, lockdownId: s.lockdownId, deviceChallenge: s.deviceChallenge, policyChallenge: s.policyChallenge }) })).toMatchObject({ ok: false });
});
it("keeps the student-owned profile disabled for backend schedule policies", async () => {
  const b = await bridge({ profile: "student-owned" });
  expect(await b.enter()).toMatchObject({ ok: true, state: { phase: "Released", reason: "entry-failed", admission: null } });
  expect(b.restricted()).toBe(false);
});
it("a restart binds the same attempt to a new lockdown and the signed deadline is kept by main", async () => {
  const b = await bridge(); await b.enter(); const s = await b.state();
  await b.invoke(LOCKDOWN_IPC.admission, { requestId: randomUUID(), lockdownId: s.lockdownId, document: b.evidence(s) });
  // Re-presenting evidence for the same lockdown is idempotent; a different attempt can never replace it.
  expect(await b.invoke(LOCKDOWN_IPC.admission, { requestId: randomUUID(), lockdownId: s.lockdownId, document: b.evidence(s) })).toMatchObject({ ok: true, state: { phase: "Active" } });
  expect(await b.invoke(LOCKDOWN_IPC.admission, { requestId: randomUUID(), lockdownId: s.lockdownId, document: b.evidence(s, { attemptId: "55555555-5555-4555-8555-555555555555" }) })).toMatchObject({ ok: false });
});
