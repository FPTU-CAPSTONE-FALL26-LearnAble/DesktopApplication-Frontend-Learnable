// @vitest-environment node
import { randomUUID } from "node:crypto";
import { expect, it, vi } from "vitest";
import type { IpcMainInvokeEvent } from "electron";
import { LOCKDOWN_IPC } from "@shared/contracts/lockdown";
import { createBridge } from "../lockdown/test-bridge";
import { createDisplayObserver, type DisplaySource, type PhysicalTopology } from "./observer";

const handlers = vi.hoisted(() => new Map<string, (e: IpcMainInvokeEvent, ...args: unknown[]) => unknown>());
vi.mock("electron", () => ({ ipcMain: { handle: (n: string, h: (e: IpcMainInvokeEvent, ...a: unknown[]) => unknown) => handlers.set(n, h), on() {} } }));

type Physical = PhysicalTopology | "fail" | undefined;
/** Controlled display evidence at the external boundary; the observer, preflight and lockdown are real. */
function source(initial: { logical?: number | "fail"; physical?: Physical } = {}) {
  const state = { logical: initial.logical ?? 1, physical: ("physical" in initial ? initial.physical : { outputs: 1, complete: true }) as Physical };
  let notify = () => {};
  const value: DisplaySource = {
    logical: () => { if (state.logical === "fail") throw new Error("enumeration failed"); return Array.from({ length: state.logical }, (_, i) => ({ id: 100 + i, width: 1920, height: 1080 })); },
    physical: async () => { if (state.physical === "fail") throw new Error("topology failed"); return state.physical; },
    subscribe(listener) { notify = listener; return () => { notify = () => {}; }; },
  };
  return { value, state, change: (patch: Partial<typeof state>) => { Object.assign(state, patch); notify(); } };
}
async function setup(options: { required?: boolean; src?: ReturnType<typeof source> } = {}) {
  const src = options.src ?? source();
  const observer = createDisplayObserver(src.value);
  const bridge = await createBridge(handlers, { required: options.required === false ? [] : ["single-display"], observe: async () => ({ "single-display": (await observer.assess()).observation }) });
  return { ...bridge, src, observer };
}
async function admit(b: Awaited<ReturnType<typeof setup>>) {
  await b.enter();
  const s = await b.state();
  await b.invoke(LOCKDOWN_IPC.admission, { requestId: randomUUID(), lockdownId: s.lockdownId, document: b.evidence(s) });
  b.observer.watch(a => b.lockdown.observeDisplays(a));
  return s;
}
const settle = () => new Promise(resolve => setTimeout(resolve, 0));

it("lets a verified single physical output enter and blocks a confirmed second logical display", async () => {
  const ok = await setup();
  expect(await ok.enter()).toMatchObject({ ok: true, state: { phase: "Admitting" } });
  const two = await setup({ src: source({ logical: 2 }) });
  expect(await two.enter()).toMatchObject({ ok: true, state: { phase: "Released", reason: "entry-failed" } });
  expect(two.restricted()).toBe(false);
});

it("does not treat one logical display as proof of one physical output", async () => {
  const mirrored = await setup({ src: source({ logical: 1, physical: { outputs: 2, complete: true } }) });
  expect((await mirrored.observer.assess()).observation).toMatchObject({ status: "fail", forbidden: true });
  expect(await mirrored.enter()).toMatchObject({ state: { phase: "Released", reason: "entry-failed" } });
  const unknown = await setup({ src: source({ logical: 1, physical: undefined }) });
  expect((await unknown.observer.assess()).observation).toMatchObject({ status: "unknown", forbidden: false });
  expect(await unknown.enter()).toMatchObject({ state: { phase: "Released", reason: "entry-failed" } });
  const incomplete = await setup({ src: source({ logical: 1, physical: { outputs: 1, complete: false } }) });
  expect((await incomplete.observer.assess()).observation).toMatchObject({ status: "unknown", forbidden: false });
});

it("blocks entry when required display verification fails but keeps optional unknown coverage a warning", async () => {
  const failing = await setup({ src: source({ logical: "fail" }) });
  expect((await failing.observer.assess()).observation).toMatchObject({ status: "fail", forbidden: false });
  expect(await failing.enter()).toMatchObject({ state: { phase: "Released", reason: "entry-failed" } });
  const optional = await setup({ required: false, src: source({ logical: 1, physical: "fail" }) });
  expect((await optional.observer.assess()).observation).toMatchObject({ status: "unknown", forbidden: false });
  expect(await optional.enter()).toMatchObject({ state: { phase: "Admitting" } });
});

it("rechecks displays immediately before arming completes", async () => {
  const src = source();
  const observer = createDisplayObserver(src.value);
  let calls = 0;
  // Pre-flight and entry see one display; the display appears while arming.
  const bridge = await createBridge(handlers, { required: ["single-display"], observe: async () => { if (calls++ >= 2) src.state.logical = 2; return { "single-display": (await observer.assess()).observation }; } });
  expect(await bridge.enter()).toMatchObject({ state: { phase: "Released", reason: "entry-failed" } });
  expect(bridge.restricted()).toBe(false);
});

it("suspends answering when a display is attached or docked, preserving the attempt and deadline with minimal evidence", async () => {
  const b = await setup();
  await admit(b);
  b.src.change({ logical: 2 });
  await settle();
  expect(await b.state()).toMatchObject({ phase: "Suspended", canAnswer: false, suspensions: ["second-display-attached"], admission: { attemptId: "attempt-1", deadline: 1801000 } });
  expect(b.restricted()).toBe(true);
  expect(b.lockdown.observations()).toContainEqual(expect.objectContaining({ type: "display.changed", source: "main", metadata: { logical: "2", physical: "1", verdict: "forbidden" } }));
  expect(JSON.stringify(b.lockdown.observations())).not.toContain("1920");
});

it("suspends on a mirrored attachment that logical enumeration cannot see", async () => {
  const b = await setup();
  await admit(b);
  b.src.change({ physical: { outputs: 2, complete: true } });
  await settle();
  expect(await b.state()).toMatchObject({ phase: "Suspended", suspensions: ["second-display-attached"] });
});

it("keeps answering suspended after removal; removal does not clear the reason or alter the deadline", async () => {
  const b = await setup();
  await admit(b);
  b.src.change({ logical: 2 }); await settle();
  b.src.change({ logical: 1 }); await settle();
  expect(await b.state()).toMatchObject({ phase: "Suspended", canAnswer: false, suspensions: ["second-display-attached"], admission: { deadline: 1801000 } });
  expect(b.lockdown.observations().map(o => o.type)).toContain("second-display-attached:restored");
});

it("suspends again if the display returns, and ignores optional unknown topology during the sitting", async () => {
  const b = await setup();
  await admit(b);
  b.src.change({ logical: 2 }); await settle();
  b.src.change({ logical: 1 }); await settle();
  b.src.change({ logical: 2 }); await settle();
  expect((await b.state()).suspensions).toEqual(["second-display-attached"]);
  const quiet = await setup();
  await admit(quiet);
  quiet.src.change({ physical: undefined }); await settle();
  expect(await quiet.state()).toMatchObject({ phase: "Active", canAnswer: true });
});

it("suspends at admission when a forbidden display appeared while arming", async () => {
  const b = await setup();
  await b.enter();
  const s = await b.state();
  b.lockdown.observeDisplays({ verdict: "forbidden", logical: 2, physical: 1 });
  await b.invoke(LOCKDOWN_IPC.admission, { requestId: randomUUID(), lockdownId: s.lockdownId, document: b.evidence(s) });
  expect(await b.state()).toMatchObject({ phase: "Suspended", canAnswer: false, suspensions: ["second-display-attached"] });
});

it("keeps the emergency exit available while suspended for a display", async () => {
  const b = await setup();
  const s = await admit(b);
  b.src.change({ logical: 2 }); await settle();
  expect(await b.invoke(LOCKDOWN_IPC.exit, { requestId: randomUUID(), lockdownId: s.lockdownId })).toMatchObject({ ok: true, state: { phase: "Released", reason: "emergency-exit" } });
  expect(b.restricted()).toBe(false);
});

it("marks a removed display restored even when topology coverage is incomplete, as on the shipped Windows provider", async () => {
  const b = await setup({ required: false, src: source({ physical: undefined }) });
  await admit(b);
  b.src.change({ logical: 2 }); await settle();
  expect((await b.state()).suspensions).toEqual(["second-display-attached"]);
  b.src.change({ logical: 1 }); await settle();
  expect(b.lockdown.observations().map(o => o.type)).toContain("second-display-attached:restored");
  expect(await b.state()).toMatchObject({ phase: "Suspended", canAnswer: false });
});
