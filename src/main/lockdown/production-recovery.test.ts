// @vitest-environment node
import { expect, it, vi } from "vitest";
import type { IpcMainInvokeEvent } from "electron";
import { capabilities, type Observation } from "@shared/contracts/preflight";
import { AdmissionRefused, type AdmissionSource, type AdmittedAttempt } from "./admission-source";
import { createAuditStore, type AuditFiles } from "../audit/store";

const handlers = vi.hoisted(() => new Map<string, (e: IpcMainInvokeEvent, ...args: unknown[]) => unknown>());
vi.mock("electron", () => ({ ipcMain: { handle: (n: string, h: (e: IpcMainInvokeEvent, ...a: unknown[]) => unknown) => handlers.set(n, h), on: () => {} } }));
import { createBridge } from "./test-bridge";

const identity = { scheduleId: "11111111-1111-4111-8111-111111111111", enrollmentId: "22222222-2222-4222-8222-222222222222", candidateId: "33333333-3333-4333-8333-333333333333" };
const attemptId = "44444444-4444-4444-8444-444444444444";
const admitted = (): AdmittedAttempt => ({ ...identity, attemptId, deadline: 1_801_000, serverTime: 1000, status: "Active" });
const ready: Observation = { status: "pass", detail: "ok" };
/** An exam service that answers admission but is unreachable for everything else, as after a network loss. */
function unreachable(): AdmissionSource & { receipt: ReturnType<typeof vi.fn> } {
  return { admit: vi.fn(async () => admitted()), attempt: vi.fn(async () => { throw new AdmissionRefused("unavailable"); }), receipt: vi.fn(() => new Promise<never>(() => {})), identify: async () => { throw new AdmissionRefused("unauthorized"); } };
}
const bridge = (admission: AdmissionSource, options: Parameters<typeof createBridge>[1] = {}) => createBridge(handlers, { schedule: { identity, admission }, observe: async () => Object.fromEntries(capabilities.map(id => [id, ready])), ...options });
/** In-memory disk at the external storage boundary. */
function disk(): AuditFiles {
  const files = new Map<string, string>();
  return { list: () => [...files].map(([name, text]) => ({ name, bytes: Buffer.byteLength(text) })), read: name => files.get(name), append(name, text) { files.set(name, (files.get(name) ?? "") + text); }, write(name, text) { files.set(name, text); }, remove: name => { files.delete(name); } };
}

it("releases independently when the watchdog reports a hang while the service is unreachable and no receipt exists", async () => {
  const backend = unreachable();
  const b = await bridge(backend);
  expect((await b.enter()).ok).toBe(true);
  expect(b.restricted()).toBe(true);
  b.watchdog.failed();
  expect(await b.state()).toMatchObject({ phase: "Released", canAnswer: false });
  expect(b.restricted()).toBe(false);
  expect(b.lockdown.state().reason).toBe("watchdog-failed");
  expect(b.lockdown.state()).not.toHaveProperty("receipt");
});

it("releases at the lease limit without any service contact or receipt", async () => {
  const backend = unreachable();
  const b = await bridge(backend);
  await b.enter();
  b.watchdog.expired();
  expect(b.lockdown.state()).toMatchObject({ phase: "Released", reason: "lease-limit" });
  expect(b.restricted()).toBe(false);
  expect(backend.receipt).not.toHaveBeenCalled();
});

it("makes repeated and mixed cleanup safe and keeps the first recorded reason", async () => {
  const b = await bridge(unreachable());
  const s = await b.enter();
  const lockdownId = (s as { state: { lockdownId: string } }).state.lockdownId;
  b.watchdog.failed(); b.watchdog.failed(); b.watchdog.expired();
  b.lockdown.emergencyExit(lockdownId); b.lockdown.emergencyExit(lockdownId);
  expect(b.lockdown.state()).toMatchObject({ phase: "Released", reason: "watchdog-failed" });
});

it("keeps editing closed after a forced release until main has re-read the same attempt", async () => {
  const backend = unreachable();
  const first = await bridge(backend);
  const one = (await first.enter()) as { state: { admission: { attemptId: string; deadline: number } } };
  first.watchdog.failed();
  handlers.clear();
  let confirm!: (value: AdmittedAttempt) => void;
  const restart: AdmissionSource = { ...backend, admit: vi.fn(() => new Promise<AdmittedAttempt>(resolve => { confirm = resolve; })) };
  const second = await bridge(restart);
  const pending = second.enter();
  await vi.waitFor(() => expect(restart.admit).toHaveBeenCalledTimes(1));
  expect(second.lockdown.state()).toMatchObject({ phase: "Admitting", canAnswer: false });
  confirm(admitted());
  const result = (await pending) as { state: { phase: string; canAnswer: boolean; admission: { attemptId: string; deadline: number } } };
  expect(result.state).toMatchObject({ phase: "Active", canAnswer: true, admission: { attemptId: one.state.admission.attemptId, deadline: one.state.admission.deadline } });
});

it("does not reopen editing after a forced release when the service cannot confirm the attempt", async () => {
  const backend = unreachable();
  const first = await bridge(backend);
  await first.enter(); first.watchdog.expired();
  handlers.clear();
  const down: AdmissionSource = { ...backend, admit: vi.fn(async () => { throw new AdmissionRefused("unavailable"); }) };
  const second = await bridge(down);
  expect(await second.enter()).toMatchObject({ state: { phase: "Released", canAnswer: false, admission: null } });
  expect(second.lockdown.state()).toMatchObject({ phase: "Released", canAnswer: false });
  expect(second.restricted()).toBe(false);
});

it("records the interruption with its source when the audit store is available", async () => {
  const audit = createAuditStore(disk(), { now: () => Date.UTC(2026, 10, 12), monotonicNow: () => 0 });
  const b = await bridge(unreachable(), { audit });
  await b.enter();
  b.watchdog.failed();
  expect(audit.snapshot().events.find(e => e.type === "recovery.released")).toMatchObject({ source: "watchdog", metadata: { reason: "watchdog-failed" } });
});
