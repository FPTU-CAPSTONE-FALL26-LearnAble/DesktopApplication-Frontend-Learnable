// @vitest-environment node
import { expect, it, vi } from "vitest";
import type { BrowserWindow, IpcMainInvokeEvent } from "electron";
import { PREFLIGHT_IPC, capabilities, type Capability, type Observation } from "@shared/contracts/preflight";
import { registerPreflightHandlers } from "./ipc";
import { createPreflight } from "./coordinator";

const handlers = vi.hoisted(() => new Map<string, (e: IpcMainInvokeEvent, ...args: unknown[]) => unknown>());
vi.mock("electron", () => ({ ipcMain: { handle: (n: string, h: (e: IpcMainInvokeEvent, ...a: unknown[]) => unknown) => handlers.set(n, h) } }));
const identity = { scheduleId: "11111111-1111-4111-8111-111111111111", enrollmentId: "22222222-2222-4222-8222-222222222222", candidateId: "33333333-3333-4333-8333-333333333333" };
const scope = { scheduleId: identity.scheduleId };
type Review = { ok: true; preflight: { ready: boolean; preflightId: string; checks: Observation[]; warnings: string[] } };

function bridge(observe: () => Promise<Partial<Record<Capability, Observation>>> = async () => ({}), required: Capability[] = [], rendererUrl = "file:///app/index.html") {
  const frame = { url: "file:///app/index.html#/exam" };
  const contents = { mainFrame: frame };
  const event = { sender: contents, senderFrame: frame } as unknown as IpcMainInvokeEvent;
  const window = { isDestroyed: () => false, webContents: contents } as unknown as BrowserWindow;
  const preflight = createPreflight({ now: () => 1000, observe, schedule: { read: async () => identity }, scheduleProfile: "demo", rules: { capabilities: capabilities.map(id => ({ id, required: required.includes(id) })) } });
  registerPreflightHandlers(preflight, () => window, rendererUrl);
  const invoke = (channel: string, ...args: unknown[]) => handlers.get(channel)!(event, ...args);
  return { invoke, review: async () => (await invoke(PREFLIGHT_IPC.prepareSchedule, scope) as Review).preflight, event, frame };
}

it.each(["http://student@localhost:5173/index.html", "http://student:secret@localhost:5173/index.html", "http://localhost:5173/index.html?changed=true", "invalid-url"])("denies an untrusted preflight document: %s", url => {
  const b = bridge(undefined, undefined, "http://localhost:5173/index.html");
  b.frame.url = url;
  expect(() => b.invoke(PREFLIGHT_IPC.prepareSchedule, scope)).toThrow("Untrusted");
});
it("keeps unavailable optional checks as warnings and lets each pre-flight enter once", async () => {
  const b = bridge();
  const result = await b.review();
  expect(result.ready).toBe(true);
  expect(result.checks.every(c => c.status === "unknown")).toBe(true);
  expect(await b.invoke(PREFLIGHT_IPC.entry, result.preflightId)).toMatchObject({ eligible: true, restrictionsEnabled: false, admissionAvailable: false });
  await expect(b.invoke(PREFLIGHT_IPC.entry, result.preflightId)).rejects.toThrow();
});
it.each(["pass", "fail", "unknown"] as const)("required capabilities obey %s observations", async status => {
  const b = bridge(async () => ({ "input-restrictions": { status, detail: "Controlled native observation" } }), ["input-restrictions"]);
  expect((await b.review()).ready).toBe(status === "pass");
});
it("confirmed forbidden conditions block even optional demo capabilities", async () => {
  const b = bridge(async () => ({ "vm-detection": { status: "fail", detail: "Virtual machine detected", forbidden: true } }));
  expect(await b.review()).toMatchObject({ ready: false });
});
it("optional operational failures remain warnings rather than fabricated forbidden findings", async () => {
  const b = bridge(async () => ({ "vm-detection": { status: "fail", detail: "VM inspection failed", forbidden: false } }));
  expect(await b.review()).toMatchObject({ ready: true, checks: expect.arrayContaining([expect.objectContaining({ id: "vm-detection", status: "fail", forbidden: false })]), warnings: expect.arrayContaining(["vm-detection: fail — reduced protection"]) });
});
it("rechecks volatile conditions and never arms after a change", async () => {
  let status: Observation["status"] = "pass";
  const b = bridge(async () => ({ "input-restrictions": { status, detail: "Controlled observation" } }), ["input-restrictions"]);
  const result = await b.review();
  status = "unknown";
  expect(await b.invoke(PREFLIGHT_IPC.entry, result.preflightId)).toMatchObject({ eligible: false, restrictionsEnabled: false });
});
it("rejects wrong frames, extra arguments and malformed inputs", async () => {
  const b = bridge();
  const prepare = handlers.get(PREFLIGHT_IPC.prepareSchedule)!;
  expect(() => prepare({ ...b.event, sender: {} } as IpcMainInvokeEvent, scope)).toThrow("Untrusted");
  expect(() => prepare({ ...b.event, senderFrame: { url: "file:///app/index.html" } } as IpcMainInvokeEvent, scope)).toThrow("Untrusted");
  b.frame.url = "file:///other/index.html";
  expect(() => b.invoke(PREFLIGHT_IPC.prepareSchedule, scope)).toThrow("Untrusted");
  b.frame.url = "file:///app/index.html";
  expect(() => b.invoke(PREFLIGHT_IPC.prepareSchedule, scope, true)).toThrow("Invalid");
  for (const payload of [{ scheduleId: "not-a-uuid" }, { ...scope, extra: true }, "x".repeat(100000)]) {
    await expect(b.invoke(PREFLIGHT_IPC.prepareSchedule, payload)).rejects.toThrow();
  }
});
