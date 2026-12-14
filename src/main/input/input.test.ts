// @vitest-environment node
import { randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import type { IpcMainInvokeEvent } from "electron";
import { PREFLIGHT_IPC } from "@shared/contracts/preflight";
import { LOCKDOWN_IPC } from "@shared/contracts/lockdown";
import { admissionSource, admittedAttempt, attemptId, createBridge } from "../lockdown/test-bridge";
import { createInputObserver, nativeWindowHandle, PROBE_MISSES_BEFORE_FAILED, type InputEvent, type InputSource } from "./observer";

const handlers = vi.hoisted(() => new Map<string, (e: IpcMainInvokeEvent, ...args: unknown[]) => unknown>());
vi.mock("electron", () => ({ ipcMain: { handle: (n: string, h: (e: IpcMainInvokeEvent, ...a: unknown[]) => unknown) => handlers.set(n, h), on() {} } }));

/** A controlled companion hook at the external boundary: it can refuse, go unhealthy, die and report suppressed shortcuts. */
function hook() {
  const state = {
    checkOk: true, enforceOk: true, healthy: true, openFails: false, events: [] as InputEvent[],
    checks: 0, enforced: 0, active: 0, closed: 0, lifetimes: [] as number[], losers: [] as (() => void)[],
    lose() { for (const l of this.losers) l(); },
  };
  const source: InputSource = {
    async openInput(options) {
      if (state.openFails) throw new Error("companion unavailable");
      state.lifetimes.push(options.lifetimeMs);
      state.losers.push(options.onLost);
      let installed = false, closed = false;
      return {
        async check() { state.checks++; return state.checkOk; },
        async enforce() {
          state.enforced++;
          if (!state.enforceOk || !state.healthy) return false;
          if (!installed) { installed = true; state.active++; }
          return true;
        },
        async probe() { return { healthy: installed && state.healthy, events: state.events.splice(0) }; },
        close() { if (closed) return; closed = true; state.closed++; if (installed) { installed = false; state.active--; } },
      };
    },
  };
  return { source, state };
}
async function setup(options: { required?: boolean; admit?: () => Promise<void> } = {}) {
  const h = hook();
  const admission = options.admit && admissionSource({ admit: async () => { await options.admit!(); return admittedAttempt(); } });
  const bridge = await createBridge(handlers, { required: options.required === false ? [] : ["input-restrictions"], input: h.source, admission });
  return { ...bridge, h };
}
async function admit(b: Awaited<ReturnType<typeof setup>>) {
  await b.enter();
  const s = await b.state();
  return s;
}
const settle = () => new Promise(resolve => setTimeout(resolve, 200));
const blockedKinds = (b: Awaited<ReturnType<typeof setup>>) => b.lockdown.observations().filter(o => o.type === "surface.blocked").map(o => o.metadata?.kind);

it("verifies shortcut-control readiness before entry without restricting anything", async () => {
  const b = await setup();
  const result = await b.invoke(PREFLIGHT_IPC.entry, b.request.preflightId) as { eligible: boolean; preflight: { checks: { id: string; status: string; detail: string }[] } };
  expect(result.eligible).toBe(true);
  expect(b.h.state.checks).toBeGreaterThan(0);
  expect(b.h.state.enforced).toBe(0);
  const check = result.preflight.checks.find(c => c.id === "input-restrictions")!;
  expect(check.status).toBe("pass");
  // Coverage is stated honestly, including what cannot be intercepted.
  expect(check.detail).toMatch(/Alt\+Tab/);
  expect(check.detail).toMatch(/touchpad/i);
  expect(check.detail).toMatch(/edge swipe/i);
  expect(check.detail).toMatch(/Ctrl\+Alt\+Del/);
  expect(check.detail).toMatch(/Task Manager/);
});

it("blocks entry when required shortcut control cannot be verified or applied, and leaves no hook behind", async () => {
  const unverifiable = await setup();
  unverifiable.h.state.checkOk = false;
  expect(await unverifiable.enter()).toMatchObject({ state: { phase: "Released", reason: "entry-failed" } });
  expect(unverifiable.h.state.active).toBe(0);
  const unavailable = await setup();
  unavailable.h.state.openFails = true;
  expect(await unavailable.enter()).toMatchObject({ state: { phase: "Released", reason: "entry-failed" } });
  const unapplied = await setup();
  unapplied.h.state.enforceOk = false;
  expect(await unapplied.enter()).toMatchObject({ state: { phase: "Released", reason: "entry-failed" } });
  expect(unapplied.h.state.active).toBe(0);
  expect(unapplied.h.state.closed).toBe(unapplied.h.state.lifetimes.length);
  expect(unapplied.restricted()).toBe(false);
});

it("lets entry proceed with an honest warning when optional shortcut control cannot be applied", async () => {
  const b = await setup({ required: false });
  b.h.state.enforceOk = false;
  expect(await b.enter()).toMatchObject({ state: { phase: "Active" } });
  expect(b.lockdown.controlHealth()).toContainEqual(expect.objectContaining({ id: "input-restrictions", required: false, status: "failed" }));
  await admit(b);
  expect(await b.state()).toMatchObject({ phase: "Active", canAnswer: true });
});

it("applies the hook only while restricted, tied to the lease, and releases it on every exit path", async () => {
  const b = await setup();
  expect(b.h.state.active).toBe(0);
  const s = await admit(b);
  expect(b.h.state.active).toBe(1);
  expect(Math.max(...b.h.state.lifetimes.slice(-1))).toBeLessThanOrEqual(300000);
  expect(await b.invoke(LOCKDOWN_IPC.exit, { requestId: randomUUID(), lockdownId: s.lockdownId })).toMatchObject({ ok: true, state: { phase: "Released", reason: "emergency-exit" } });
  expect(b.h.state.active).toBe(0);
  const closed = b.h.state.closed;
  // Cleanup is repeatable, and a later signal from the dead session changes nothing.
  b.lockdown.emergencyExit(s.lockdownId!);
  b.h.state.lose(); b.h.state.healthy = false; await settle();
  expect(b.h.state.closed).toBe(closed);
  expect(await b.state()).toMatchObject({ phase: "Released", suspensions: [] });
});

it("keeps the emergency exit available while suspended for lost shortcut control", async () => {
  const b = await setup();
  const s = await admit(b);
  b.h.state.healthy = false; await settle();
  expect(await b.state()).toMatchObject({ phase: "Suspended" });
  expect(await b.invoke(LOCKDOWN_IPC.exit, { requestId: randomUUID(), lockdownId: s.lockdownId })).toMatchObject({ ok: true, state: { phase: "Released", reason: "emergency-exit" } });
  expect(b.restricted()).toBe(false);
  expect(b.h.state.active).toBe(0);
});

it("suspends an admitted attempt when required hook health is lost, preserving attempt and deadline", async () => {
  const b = await setup();
  await admit(b);
  b.h.state.healthy = false; await settle();
  expect(await b.state()).toMatchObject({ phase: "Suspended", canAnswer: false, suspensions: ["required-input-control-failed"], admission: { attemptId, deadline: 1801000 } });
  expect(b.restricted()).toBe(true);
  expect(b.lockdown.observations()).toContainEqual(expect.objectContaining({ type: "control.failed", metadata: { id: "input-restrictions" } }));
});

it("resumes answering by itself once the hook holds again, keeping the loss on record and asking no staff code", async () => {
  const b = await setup();
  await admit(b);
  b.h.state.healthy = false; await settle();
  expect(await b.state()).toMatchObject({ phase: "Suspended", canAnswer: false, suspensions: ["required-input-control-failed"] });
  b.h.state.healthy = true; await settle();
  expect(await b.state()).toMatchObject({ phase: "Active", canAnswer: true, suspensions: [], admission: { attemptId, deadline: 1801000 } });
  expect(b.lockdown.observations().map(o => o.type)).toEqual(expect.arrayContaining(["required-input-control-failed", "required-input-control-failed:restored", "resumed:input-control"]));
});

it("keeps other reasons when the hook holds again", async () => {
  const b = await setup();
  await admit(b);
  b.h.state.healthy = false; await settle();
  b.lockdown.observe("forbidden-process-detected", true);
  b.h.state.healthy = true; await settle();
  expect(await b.state()).toMatchObject({ phase: "Suspended", canAnswer: false, suspensions: ["forbidden-process-detected"] });
});

describe("hook health probes", () => {
  /** A companion whose probes answer from a script, then stay healthy. */
  const scripted = (results: boolean[]): InputSource => ({
    async openInput() {
      return { async check() { return true; }, async enforce() { return true; }, close() {},
        async probe() { return { healthy: results.length ? results.shift()! : true, events: [] }; } };
    },
  });
  const run = async (results: boolean[]) => {
    const failed = vi.fn(), restored = vi.fn();
    const started = await createInputObserver(scripted(results), { pollMs: 2 }).start({ failed, restored, blocked() {} }, 10_000);
    await new Promise(resolve => setTimeout(resolve, 80));
    started.stop();
    return { failed, restored };
  };

  it("does not count the hook as lost for fewer failed probes in a row than the limit", async () => {
    // Start or search in front: the probe's own test key cannot reach a hook that is still working.
    const { failed, restored } = await run([false, false, true, false, false, true]);
    expect(PROBE_MISSES_BEFORE_FAILED).toBe(3);
    expect(failed).not.toHaveBeenCalled();
    expect(restored).not.toHaveBeenCalled();
  });

  it("reports the hook lost after the limit, once, and restored at the next healthy probe", async () => {
    const { failed, restored } = await run([false, false, false, false, true]);
    expect(failed).toHaveBeenCalledOnce();
    expect(restored).toHaveBeenCalledOnce();
  });
});

it("suspends when the companion dies, and cannot claim restored coverage afterwards", async () => {
  const b = await setup();
  await admit(b);
  b.h.state.lose(); await settle();
  expect(await b.state()).toMatchObject({ phase: "Suspended", canAnswer: false, suspensions: ["required-input-control-failed"] });
  b.h.state.healthy = true; await settle();
  expect(b.lockdown.observations().map(o => o.type)).not.toContain("required-input-control-failed:restored");
});

it("only records hook loss for an optional capability and keeps answering", async () => {
  const b = await setup({ required: false });
  await admit(b);
  b.h.state.healthy = false; await settle();
  expect(await b.state()).toMatchObject({ phase: "Active", canAnswer: true, suspensions: [] });
  expect(b.lockdown.observations()).toContainEqual(expect.objectContaining({ type: "control.failed", metadata: { id: "input-restrictions" } }));
});

it("loses the hook while arming: required releases before admission", async () => {
  // Admission never confirms, so the session is still Admitting when the hook goes.
  const b = await setup({ admit: () => new Promise(() => {}) });
  void b.enter();
  await vi.waitFor(async () => expect((await b.state()).phase).toBe("Admitting"));
  b.h.state.lose(); await settle();
  expect(await b.state()).toMatchObject({ phase: "Released", reason: "required-input-control-failed" });
  expect(b.h.state.active).toBe(0);
});

it("reports a shortcut as blocked only when suppression was confirmed, carrying no keystroke content", async () => {
  const b = await setup();
  const notices: { kind: string; label: string }[] = [];
  b.lockdown.onBlocked(n => notices.push({ kind: n.kind, label: n.label }));
  await admit(b);
  b.h.state.events.push({ disposition: "blocked", kind: "alt-tab", count: 3 }, { disposition: "blocked", kind: "windows-key", count: 1 });
  await settle();
  expect(blockedKinds(b)).toEqual(expect.arrayContaining(["alt-tab", "windows-key"]));
  expect(notices.map(n => n.kind)).toEqual(expect.arrayContaining(["alt-tab", "windows-key"]));
  expect(notices.every(n => n.label === "")).toBe(true);
  expect(JSON.stringify(b.lockdown.observations())).not.toMatch(/keystroke|vk|scan/i);
});

it("reports a shortcut it deliberately lets through as observed, never as blocked", async () => {
  const b = await setup();
  const notices: string[] = [];
  b.lockdown.onBlocked(n => notices.push(n.kind));
  await admit(b);
  b.h.state.events.push({ disposition: "observed", kind: "task-manager", count: 1 });
  await settle();
  expect(notices).toEqual([]);
  expect(blockedKinds(b)).toEqual([]);
  expect(b.lockdown.observations()).toContainEqual(expect.objectContaining({ type: "input.observed", metadata: { kind: "task-manager", count: "1" } }));
  expect(await b.state()).toMatchObject({ phase: "Active", canAnswer: true });
});

it("reports nothing as blocked when enforcement never applied", async () => {
  const b = await setup({ required: false });
  b.h.state.enforceOk = false;
  await admit(b);
  b.h.state.events.push({ disposition: "blocked", kind: "alt-tab", count: 1 });
  await settle();
  expect(blockedKinds(b)).toEqual([]);
});

it("does not extend or replace the lease when entry is requested again", async () => {
  const b = await setup();
  await admit(b);
  const before = b.h.state.lifetimes.length;
  await b.enter();
  expect(b.h.state.lifetimes.length).toBe(before);
  expect(b.h.state.active).toBe(1);
});

describe("window handle forwarding", () => {
  it("extracts a positive HWND from 64-bit and 32-bit native handle buffers", () => {
    const buf64 = Buffer.alloc(8);
    buf64.writeBigUInt64LE(0x0000000100230456n, 0);
    expect(nativeWindowHandle({ getNativeWindowHandle: () => buf64 })).toBe(0x0000000100230456n);

    const buf32 = Buffer.alloc(4);
    buf32.writeUInt32LE(0x123456, 0);
    expect(nativeWindowHandle({ getNativeWindowHandle: () => buf32 })).toBe(0x123456n);

    expect(nativeWindowHandle({ getNativeWindowHandle: () => Buffer.alloc(8) })).toBeUndefined();
    expect(nativeWindowHandle(null)).toBeUndefined();
  });

  it("forwards the exam window handle on enforce and on probe-failure reinstatement", async () => {
    const handles: (bigint | undefined)[] = [];
    let probeCount = 0;
    const source: InputSource = {
      async openInput() {
        return {
          async check() { return true; },
          async enforce(hwnd) { handles.push(hwnd); return true; },
          async probe() { return { healthy: ++probeCount > 1, events: [] }; },
          close() {},
        };
      },
    };
    const started = await createInputObserver(source, { pollMs: 5 }).start({ failed() {}, restored() {}, blocked() {} }, 10_000, 987654n);
    await new Promise(resolve => setTimeout(resolve, 40));
    started.stop();
    expect(handles.length).toBeGreaterThanOrEqual(2);
    expect(handles.every(h => h === 987654n)).toBe(true);
  });

  it("recovers any leftover touchpad backup on startup without throwing when unavailable", async () => {
    let restored = 0, closed = 0;
    const source: InputSource = {
      async openInput() {
        return {
          async check() { return true; },
          async enforce() { return true; },
          async restore() { restored++; return true; },
          async probe() { return { healthy: true, events: [] }; },
          close() { closed++; },
        };
      },
    };
    await createInputObserver(source).recover();
    expect(restored).toBe(1);
    expect(closed).toBe(1);

    const failing: InputSource = { async openInput() { throw new Error("unavailable"); } };
    await expect(createInputObserver(failing).recover()).resolves.toBeUndefined();
  });
});
