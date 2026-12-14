// @vitest-environment node
import { randomUUID } from "node:crypto";
import { expect, it, vi } from "vitest";
import type { IpcMainInvokeEvent } from "electron";
import { PREFLIGHT_IPC } from "@shared/contracts/preflight";
import { LOCKDOWN_IPC } from "@shared/contracts/lockdown";

const handlers = vi.hoisted(() => new Map<string, (e: IpcMainInvokeEvent, ...args: unknown[]) => unknown>());
const subscriptions = vi.hoisted(() => new Map<string, (e: IpcMainInvokeEvent) => unknown>());
vi.mock("electron", () => ({ ipcMain: { handle: (n: string, h: (e: IpcMainInvokeEvent, ...a: unknown[]) => unknown) => handlers.set(n, h), on: (n: string, h: (e: IpcMainInvokeEvent) => unknown) => subscriptions.set(n, h) } }));
import { admissionSource, admittedAttempt, attemptId, createBridge, scheduleIdentity } from "./test-bridge";
const bridge = (options: Parameters<typeof createBridge>[1] = {}) => createBridge(handlers, options);
/** Admission that waits for the test, so a session can be observed while Admitting. */
function gated() {
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  return { release, admission: admissionSource({ admit: async () => { await gate; return admittedAttempt(); } }) };
}

it.each(["http://student@localhost:5173/index.html", "http://student:secret@localhost:5173/index.html", "http://localhost:5173/index.html?changed=true", "invalid-url"])("denies an untrusted lockdown document: %s", async url => {
  const b = await bridge({ rendererUrl: "http://localhost:5173/index.html" });
  b.frame.url = url;
  expect(await b.enter()).toMatchObject({ ok: false, error: "DENIED" });
});
it("arms before admission, admits through main and releases without asserting submission", async () => {
  const g = gated();
  const b = await bridge({ admission: g.admission });
  expect(await b.state()).toMatchObject({ phase: "Idle", canAnswer: false });
  const entering = b.enter();
  await vi.waitFor(async () => expect((await b.state()).phase).toBe("Admitting"));
  const s = await b.state();
  expect(s).toMatchObject({ canAnswer: false });
  expect(b.restricted()).toBe(true);
  await expect(b.invoke(PREFLIGHT_IPC.prepareSchedule, { scheduleId: scheduleIdentity.scheduleId })).rejects.toThrow("Existing restriction session");
  g.release();
  expect(await entering).toMatchObject({ ok: true, state: { phase: "Active", canAnswer: true, admission: { attemptId } } });
  await b.invoke(LOCKDOWN_IPC.exit, { requestId: randomUUID(), lockdownId: s.lockdownId });
  expect(await b.state()).toMatchObject({ phase: "Released", canAnswer: false, admission: { attemptId } });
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
it("rejects tampering and malformed bridge messages", async () => {
  const b = await bridge();
  const handler = handlers.get(LOCKDOWN_IPC.entry)!;
  for (const event of [{ ...b.event, sender: {} }, { ...b.event, senderFrame: { url: b.frame.url } }]) {
    expect(await handler(event as IpcMainInvokeEvent, b.request)).toMatchObject({ ok: false, error: "DENIED" });
  }
  b.frame.url = "file:///other/index.html";
  expect(await b.enter()).toMatchObject({ ok: false });
  b.frame.url = "file:///app/index.html";
  for (const payload of [{ ...b.request, extra: true }, { ...b.request, requestId: "x".repeat(100000) }, true]) expect(await b.invoke(LOCKDOWN_IPC.entry, payload)).toMatchObject({ ok: false });
  expect(b.restricted()).toBe(false);
});
it.each([{ acquireFails: true }, { recoveryFails: true }])("unavailable required window/recovery controls prevent admission: %j", async options => {
  const b = await bridge(options); await b.enter();
  expect(await b.state()).toMatchObject({ phase: "Released", canAnswer: false, admission: null });
  expect(b.restricted()).toBe(false);
});
it("focus loss remains an observation, but required-control failure suspends the same attempt", async () => {
  const b = await bridge(); await b.enter();
  b.signals.focus(false);
  expect(await b.state()).toMatchObject({ phase: "Active", canAnswer: true, reason: null });
  expect(b.lockdown.observations().at(-1)).toMatchObject({ type: "focus-lost-observation" });
  b.setNow(1100);
  b.signals.focus(true); b.signals.fail();
  expect(b.lockdown.observations().at(-1)).toMatchObject({ type: "required-window-control-failed", elapsedMs: 100, source: "main" });
  expect(await b.state()).toMatchObject({ phase: "Suspended", canAnswer: false, admission: { attemptId, deadline: 1801000 } });
  b.signals.focus(true);
  expect(await b.state()).toMatchObject({ phase: "Suspended", reason: "required-window-control-failed" });
  b.demo.exit(b.demo.state().sessionId);
  expect(b.restricted()).toBe(false);
});
it("state subscriptions target the authorized main frame and stop delivering after removal", async () => {
  const g = gated();
  const b = await bridge({ admission: g.admission });
  const entering = b.enter();
  await vi.waitFor(async () => expect((await b.state()).phase).toBe("Admitting"));
  subscriptions.get(LOCKDOWN_IPC.subscribe)!({ ...b.event, sender: {} } as IpcMainInvokeEvent);
  b.signals.focus(false);
  expect(b.frame.send).not.toHaveBeenCalled();
  subscriptions.get(LOCKDOWN_IPC.subscribe)!(b.event);
  g.release(); await entering;
  expect(b.frame.send).toHaveBeenLastCalledWith(LOCKDOWN_IPC.changed, expect.objectContaining({ phase: "Active", canAnswer: true }));
  subscriptions.get(LOCKDOWN_IPC.unsubscribe)!(b.event);
  const delivered = b.frame.send.mock.calls.length;
  b.signals.focus(false); b.signals.fail();
  expect(b.frame.send).toHaveBeenCalledTimes(delivered);
});
it("activity subscriptions receive only mapped, allow-listed events while the exam runs", async () => {
  const b = await bridge(); await b.enter();
  subscriptions.get(LOCKDOWN_IPC.activitySubscribe)!(b.event);
  b.frame.send.mockClear();
  b.signals.focus(false);
  b.signals.fail("minimize");
  const sent = b.frame.send.mock.calls.filter(([channel]) => channel === LOCKDOWN_IPC.activity).map(([, signal]) => (signal as { type: string }).type);
  expect(sent).toEqual(["EXAM_WINDOW_FOCUS_LOST", "EXAM_WINDOW_MINIMIZED", "EXAM_WINDOW_RESTORED"]);
  subscriptions.get(LOCKDOWN_IPC.activityUnsubscribe)!(b.event);
  b.frame.send.mockClear();
  b.signals.focus(true);
  expect(b.frame.send.mock.calls.filter(([channel]) => channel === LOCKDOWN_IPC.activity)).toEqual([]);
});
it("closes editing at the deadline and keeps emergency release available", async () => {
  vi.useFakeTimers();
  try {
    const b = await bridge({ admission: admissionSource({ admit: async () => admittedAttempt({ deadline: 1100 }), attempt: async () => admittedAttempt({ deadline: 1100 }) }) });
    await b.enter();
    const state = await b.state();
    b.setNow(1100);
    await vi.advanceTimersByTimeAsync(100);
    expect(await b.state()).toMatchObject({ phase: "Suspended", canAnswer: false, reason: "deadline-expired" });
    expect(b.restricted()).toBe(true);
    await b.invoke(LOCKDOWN_IPC.exit, { requestId: randomUUID(), lockdownId: state.lockdownId });
    expect(await b.state()).toMatchObject({ phase: "Released", canAnswer: false, reason: "emergency-exit" });
    expect(b.restricted()).toBe(false);
  } finally { vi.useRealTimers(); }
});
