// @vitest-environment node
import { readFileSync } from "node:fs";
import { sign } from "node:crypto";
import { expect, it, vi } from "vitest";
import type { BrowserWindow, IpcMainInvokeEvent } from "electron";
import { PREFLIGHT_IPC, capabilities, type Policy, type Observation } from "@shared/contracts/preflight";
import { registerPreflightHandlers } from "./ipc";
import { createPreflight } from "./coordinator";

const handlers = vi.hoisted(() => new Map<string, (e: IpcMainInvokeEvent, ...args: unknown[]) => unknown>());
vi.mock("electron", () => ({ ipcMain: { handle: (n: string, h: (e: IpcMainInvokeEvent, ...a: unknown[]) => unknown) => handlers.set(n, h) } }));
const scope = { examId: "exam-1", candidateId: "student-1" };
const privateKey = readFileSync("fixtures/policy-service/private.pem", "utf8");
const publicKey = readFileSync("fixtures/policy-service/public.pem", "utf8");
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object") return `{${Object.keys(value).sort().map(k => `${JSON.stringify(k)}:${canonical((value as Record<string, unknown>)[k])}`).join(",")}}`;
  return JSON.stringify(value);
}
function document(overrides: Record<string, unknown> = {}) {
  const policy = { ...scope, schemaVersion: 1, purpose: "exam-policy", policyId: "policy-1", version: 1, issuedAt: 1000, expiresAt: 61000, challenge: "a".repeat(64), profile: "demo", navigation: { app: [], resources: [], api: [], media: [], authentication: [] }, capabilities: capabilities.map(id => ({ id, required: false })), forbiddenApplications: ["forbidden.exe"], approvedAssistiveTools: ["nvda.exe"], clipboard: { clearOnEntry: true, allowCopy: false, allowPaste: false, accommodation: "" }, exit: { staffAuthorizationRequired: true, emergencyDemoExit: true, maxDemoSeconds: 300 }, ...overrides };
  const payload = canonical(policy);
  return { keyId: "test", payload, signature: sign(null, Buffer.from(`LearnAble/exam-policy/v1\ntest\n${payload}`), privateKey).toString("base64") };
}
function bridge(observe: () => Promise<Partial<Record<typeof capabilities[number], Observation>>> = async () => ({}), keys: Record<string, string> = { test: publicKey }, rendererUrl = "file:///app/index.html") {
  let now = 1000;
  const frame = { url: "file:///app/index.html#/preflight" };
  const contents = { mainFrame: frame };
  const event = { sender: contents, senderFrame: frame } as unknown as IpcMainInvokeEvent;
  const window = { isDestroyed: () => false, webContents: contents } as unknown as BrowserWindow;
  registerPreflightHandlers(createPreflight({ keys, now: () => now, observe }), () => window, rendererUrl);
  return { invoke: (channel: string, ...args: unknown[]) => handlers.get(channel)!(event, ...args), event, frame, setNow: (value: number) => { now = value; } };
}
it.each(["http://student@localhost:5173/index.html", "http://student:secret@localhost:5173/index.html", "http://localhost:5173/index.html?changed=true", "invalid-url"])("denies an untrusted preflight document: %s", url => {
  const b = bridge(undefined, undefined, "http://localhost:5173/index.html");
  b.frame.url = url;
  expect(() => b.invoke(PREFLIGHT_IPC.prepare, scope, document())).toThrow("Untrusted");
});
it.each(["wrong-purpose", "noncanonical", "oversized-utf8"])("rejects correctly signed policy envelopes with %s encoding", async attack => {
  const envelope = document();
  if (attack === "noncanonical") envelope.payload = JSON.stringify(JSON.parse(envelope.payload), null, 2);
  if (attack === "oversized-utf8") envelope.payload = canonical({ ...JSON.parse(envelope.payload), forbiddenApplications: Array(64).fill("ữ".repeat(128)) });
  const purpose = attack === "wrong-purpose" ? "exam-admission" : "exam-policy";
  envelope.signature = sign(null, Buffer.from(`LearnAble/${purpose}/v1\ntest\n${envelope.payload}`), privateKey).toString("base64");
  await expect(bridge().invoke(PREFLIGHT_IPC.prepare, scope, envelope)).rejects.toThrow();
});
it("verifies policy through the bridge and keeps unavailable optional checks as warnings", async () => {
  const b = bridge();
  const result = await b.invoke(PREFLIGHT_IPC.prepare, scope, document()) as { ready: boolean; checks: Observation[]; preflightId: string; policy: Policy };
  expect(result.ready).toBe(true);
  expect(result.checks.every(c => c.status === "unknown")).toBe(true);
  expect(result.policy.clipboard.clearOnEntry).toBe(true);
  expect(await b.invoke(PREFLIGHT_IPC.entry, result.preflightId)).toMatchObject({ eligible: true, restrictionsEnabled: false, admissionAvailable: false });
  await expect(b.invoke(PREFLIGHT_IPC.entry, result.preflightId)).rejects.toThrow();
});
it.each(["pass", "fail", "unknown"] as const)("required capabilities obey %s observations", async status => {
  const b = bridge(async () => ({ "input-restrictions": { status, detail: "Controlled native observation" } }));
  const result = await b.invoke(PREFLIGHT_IPC.prepare, scope, document({ capabilities: capabilities.map(id => ({ id, required: id === "input-restrictions" })) })) as { ready: boolean };
  expect(result.ready).toBe(status === "pass");
});
it("confirmed forbidden conditions block even optional demo capabilities", async () => {
  const b = bridge(async () => ({ "single-display": { status: "fail", detail: "Second display detected", forbidden: true } }));
  expect(await b.invoke(PREFLIGHT_IPC.prepare, scope, document())).toMatchObject({ ready: false });
});
it("optional operational failures remain warnings rather than fabricated forbidden findings", async () => {
  const b = bridge(async () => ({ "single-display": { status: "fail", detail: "Display enumeration failed", forbidden: false } }));
  expect(await b.invoke(PREFLIGHT_IPC.prepare, scope, document())).toMatchObject({ ready: true, checks: expect.arrayContaining([expect.objectContaining({ id: "single-display", status: "fail", forbidden: false })]), warnings: expect.arrayContaining(["single-display: fail — reduced protection"]) });
});
it("rechecks volatile conditions and never arms after a change", async () => {
  let status: Observation["status"] = "pass";
  const b = bridge(async () => ({ "input-restrictions": { status, detail: "Controlled observation" } }));
  const result = await b.invoke(PREFLIGHT_IPC.prepare, scope, document({ capabilities: capabilities.map(id => ({ id, required: id === "input-restrictions" })) })) as { preflightId: string };
  status = "unknown";
  expect(await b.invoke(PREFLIGHT_IPC.entry, result.preflightId)).toMatchObject({ eligible: false, restrictionsEnabled: false });
});
it.each([
  { schemaVersion: 2 }, { candidateId: "other" }, { examId: "other" }, { expiresAt: 999 }, { issuedAt: 1001 },
  { expiresAt: 301001 }, { capabilities: [] }, { purpose: "admission" }, { exit: { staffAuthorizationRequired: true, emergencyDemoExit: false, maxDemoSeconds: 300 } },
])("rejects policy attacks: %j", async attack => {
  const b = bridge();
  await expect(b.invoke(PREFLIGHT_IPC.prepare, scope, document(attack))).rejects.toThrow();
});
it("denies unsigned, tampered, unknown-key and production-unpinned documents", async () => {
  const b = bridge();
  for (const envelope of [document().payload, { ...document(), signature: undefined }, { ...document(), payload: document().payload.replace("exam-1", "exam-2") }, { ...document(), keyId: "unknown" }]) {
    await expect(b.invoke(PREFLIGHT_IPC.prepare, scope, envelope)).rejects.toThrow();
  }
  const production = bridge(async () => ({}), {});
  await expect(production.invoke(PREFLIGHT_IPC.prepare, scope, document())).rejects.toThrow();
});
it("denies replay and expiry, invalidating prior readiness on failed refresh", async () => {
  const b = bridge();
  const result = await b.invoke(PREFLIGHT_IPC.prepare, scope, document()) as { preflightId: string };
  await expect(b.invoke(PREFLIGHT_IPC.prepare, scope, document())).rejects.toThrow();
  await expect(b.invoke(PREFLIGHT_IPC.entry, result.preflightId)).rejects.toThrow();
  const fresh = await b.invoke(PREFLIGHT_IPC.prepare, scope, document({ challenge: "b".repeat(64) })) as { preflightId: string };
  b.setNow(61000);
  await expect(b.invoke(PREFLIGHT_IPC.entry, fresh.preflightId)).rejects.toThrow();
});
it("rejects wrong frames/documents, extra arguments and malformed or oversized inputs", async () => {
  const b = bridge();
  const prepare = handlers.get(PREFLIGHT_IPC.prepare)!;
  expect(() => prepare({ ...b.event, sender: {} } as IpcMainInvokeEvent, scope, document())).toThrow("Untrusted");
  expect(() => prepare({ ...b.event, senderFrame: { url: "file:///app/index.html" } } as IpcMainInvokeEvent, scope, document())).toThrow("Untrusted");
  b.frame.url = "file:///other/index.html";
  expect(() => b.invoke(PREFLIGHT_IPC.prepare, scope, document())).toThrow("Untrusted");
  b.frame.url = "file:///app/index.html";
  expect(() => b.invoke(PREFLIGHT_IPC.prepare, scope, document(), true)).toThrow("Invalid");
  for (const payload of ["{", "[".repeat(24001), "x".repeat(100000)]) {
    await expect(b.invoke(PREFLIGHT_IPC.prepare, scope, { ...document(), payload })).rejects.toThrow();
  }
});
