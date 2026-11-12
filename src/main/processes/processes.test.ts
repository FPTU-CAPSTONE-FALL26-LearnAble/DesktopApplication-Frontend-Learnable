// @vitest-environment node
import { randomUUID } from "node:crypto";
import { expect, it, vi } from "vitest";
import type { IpcMainInvokeEvent } from "electron";
import { LOCKDOWN_IPC } from "@shared/contracts/lockdown";
import { createBridge } from "../lockdown/test-bridge";
import type { ProcessMatch, ProcessSource } from "./observer";

const handlers = vi.hoisted(() => new Map<string, (e: IpcMainInvokeEvent, ...args: unknown[]) => unknown>());
vi.mock("electron", () => ({ ipcMain: { handle: (n: string, h: (e: IpcMainInvokeEvent, ...a: unknown[]) => unknown) => handlers.set(n, h), on() {} } }));

/** A controlled companion at the external boundary: only policy-listed names ever reach it, and it can die. */
function companion(initial: ProcessMatch[] = []) {
  const state = { running: initial, openFails: false, scanFails: false, opened: [] as { names: string[]; lifetimeMs: number }[], closed: 0, losers: [] as (() => void)[], lose() { for (const l of this.losers) l(); } };
  const source: ProcessSource = {
    async open(names, options) {
      if (state.openFails) throw new Error("companion unavailable");
      state.opened.push({ names, lifetimeMs: options.lifetimeMs });
      state.losers.push(options.onLost);
      return {
        async scan() { if (state.scanFails) throw new Error("scan failed"); return state.running.filter(m => names.some(n => n.toLowerCase() === m.name.toLowerCase())); },
        close() { state.closed++; },
      };
    },
  };
  return { source, state };
}
const verified = (name: string): ProcessMatch => ({ name, identity: "verified" });
async function setup(options: { running?: ProcessMatch[]; required?: boolean; forbidden?: string[]; approved?: string[]; openFails?: boolean } = {}) {
  const c = companion(options.running);
  c.state.openFails = options.openFails ?? false;
  const bridge = await createBridge(handlers, { required: options.required === false ? [] : ["forbidden-applications"], forbiddenApplications: options.forbidden ?? ["game.exe", "chat.exe"], ...(options.approved && { approvedAssistiveTools: options.approved }), processes: c.source });
  return { ...bridge, c };
}
async function admit(b: Awaited<ReturnType<typeof setup>>) {
  await b.enter();
  const s = await b.state();
  await b.invoke(LOCKDOWN_IPC.admission, { requestId: randomUUID(), lockdownId: s.lockdownId, document: b.evidence(s) });
  return s;
}
const settle = () => new Promise(resolve => setTimeout(resolve, 30));

it("blocks entry while a verified forbidden application runs, and does not close it", async () => {
  const b = await setup({ running: [verified("game.exe")] });
  expect(await b.enter()).toMatchObject({ ok: true, state: { phase: "Released", reason: "entry-failed" } });
  expect(b.restricted()).toBe(false);
  expect(b.c.state.running).toEqual([verified("game.exe")]);
});

it("lets entry proceed once the student closed the application, inspecting only policy-listed names", async () => {
  const b = await setup({ running: [verified("game.exe")] });
  b.c.state.running = [];
  expect(await b.enter()).toMatchObject({ state: { phase: "Admitting" } });
  expect(b.c.state.opened.every(o => o.names.join() === "game.exe,chat.exe")).toBe(true);
});

it("treats a name match that cannot be verified as unknown: required blocks, optional only warns", async () => {
  const required = await setup({ running: [{ name: "game.exe", identity: "unverified" }] });
  expect(await required.enter()).toMatchObject({ state: { phase: "Released", reason: "entry-failed" } });
  const optional = await setup({ required: false, running: [{ name: "game.exe", identity: "unverified" }] });
  expect(await optional.enter()).toMatchObject({ state: { phase: "Admitting" } });
});

it("blocks a required entry when inspection is unavailable rather than passing", async () => {
  const b = await setup({ openFails: true });
  expect(await b.enter()).toMatchObject({ state: { phase: "Released", reason: "entry-failed" } });
  const optional = await setup({ openFails: true, required: false });
  expect(await optional.enter()).toMatchObject({ state: { phase: "Admitting" } });
});

it("never targets approved assistive tools or OS/security processes even if the policy lists them", async () => {
  const b = await setup({ forbidden: ["NVDA.exe", "explorer.exe", "MsMpEng.exe", "game.exe"], approved: ["nvda.exe"], running: [verified("nvda.exe"), verified("explorer.exe"), verified("MsMpEng.exe")] });
  expect(await b.enter()).toMatchObject({ state: { phase: "Admitting" } });
  expect(b.c.state.opened.at(-1)!.names).toEqual(["game.exe"]);
});

it("treats a policy entry it cannot inspect safely as unknown, not as absent", async () => {
  const b = await setup({ forbidden: ["game.exe", "..\\evil path"] });
  expect(await b.enter()).toMatchObject({ state: { phase: "Released", reason: "entry-failed" } });
});

it("suspends an admitted attempt when a forbidden application appears, naming it and preserving attempt and deadline", async () => {
  const b = await setup();
  await admit(b);
  b.c.state.running = [verified("chat.exe")];
  await settle();
  expect(await b.state()).toMatchObject({ phase: "Suspended", canAnswer: false, suspensions: ["forbidden-process-detected"], detectedApplications: ["chat.exe"], admission: { attemptId: "attempt-1", deadline: 1801000 } });
  expect(b.restricted()).toBe(true);
  expect(b.lockdown.observations()).toContainEqual(expect.objectContaining({ type: "process.changed", source: "main", metadata: { verdict: "forbidden", count: "1", applications: "chat.exe" } }));
});

it("keeps answering suspended after the application closes; closing alone is not authorization", async () => {
  const b = await setup();
  await admit(b);
  b.c.state.running = [verified("chat.exe")]; await settle();
  b.c.state.running = []; await settle();
  expect(await b.state()).toMatchObject({ phase: "Suspended", canAnswer: false, suspensions: ["forbidden-process-detected"], detectedApplications: [] });
  expect(b.lockdown.observations().map(o => o.type)).toContain("forbidden-process-detected:restored");
});

it("suspends again if the application is restarted", async () => {
  const b = await setup();
  await admit(b);
  b.c.state.running = [verified("chat.exe")]; await settle();
  b.c.state.running = []; await settle();
  b.c.state.running = [verified("game.exe")]; await settle();
  expect(await b.state()).toMatchObject({ suspensions: ["forbidden-process-detected"], detectedApplications: ["game.exe"] });
});

it("suspends at admission when a forbidden application started while arming", async () => {
  const b = await setup();
  await b.enter();
  const s = await b.state();
  b.c.state.running = [verified("game.exe")]; await settle();
  await b.invoke(LOCKDOWN_IPC.admission, { requestId: randomUUID(), lockdownId: s.lockdownId, document: b.evidence(s) });
  expect(await b.state()).toMatchObject({ phase: "Suspended", canAnswer: false, suspensions: ["forbidden-process-detected"] });
});

it("follows required-capability policy when the companion fails: required suspends, optional keeps answering", async () => {
  const required = await setup();
  await admit(required);
  required.c.state.lose(); await settle();
  expect(await required.state()).toMatchObject({ phase: "Suspended", canAnswer: false, suspensions: ["process-inspection-unavailable"] });
  const optional = await setup({ required: false });
  await admit(optional);
  optional.c.state.scanFails = true; await settle();
  expect(await optional.state()).toMatchObject({ phase: "Active", canAnswer: true });
});

it("ties the companion to the restriction lease and releases it on every exit path", async () => {
  const b = await setup();
  const s = await admit(b);
  expect(b.c.state.opened.at(-1)!.lifetimeMs).toBeLessThanOrEqual(300000);
  expect(await b.invoke(LOCKDOWN_IPC.exit, { requestId: randomUUID(), lockdownId: s.lockdownId })).toMatchObject({ ok: true, state: { phase: "Released" } });
  const before = b.c.state.closed;
  expect(before).toBeGreaterThanOrEqual(2);
  b.c.state.running = [verified("game.exe")]; await settle();
  expect(await b.state()).toMatchObject({ phase: "Released", suspensions: [] });
  expect(b.c.state.closed).toBe(before);
});

it("keeps the emergency exit available while suspended for a forbidden application", async () => {
  const b = await setup();
  const s = await admit(b);
  b.c.state.running = [verified("game.exe")]; await settle();
  expect(await b.invoke(LOCKDOWN_IPC.exit, { requestId: randomUUID(), lockdownId: s.lockdownId })).toMatchObject({ ok: true, state: { phase: "Released", reason: "emergency-exit" } });
  expect(b.restricted()).toBe(false);
});
