// @vitest-environment node
import { expect, it, vi } from "vitest";
import type { IpcMainInvokeEvent } from "electron";
import { LOCKDOWN_IPC } from "@shared/contracts/lockdown";
import type { ControlHealth } from "./controls";

const handlers = vi.hoisted(() => new Map<string, (e: IpcMainInvokeEvent, ...args: unknown[]) => unknown>());
vi.mock("electron", () => ({ ipcMain: { handle: (n: string, h: (e: IpcMainInvokeEvent, ...a: unknown[]) => unknown) => handlers.set(n, h), on: () => {} } }));
import { createBridge } from "../lockdown/test-bridge";

const health = (over: Partial<ControlHealth> = {}): ControlHealth => ({ id: "capture-exclusion", required: false, status: "applied", detail: "ok", ...over });
function surfaces(results: ControlHealth[], undo = vi.fn()) {
  let failed: (id: ControlHealth["id"]) => void = () => {};
  const port = vi.fn(async (_policy: unknown, onFailure: (id: ControlHealth["id"]) => void) => { failed = onFailure; return { health: results, undo }; });
  return { port, undo, fail: (id: ControlHealth["id"]) => failed(id) };
}

it("applies surface controls at arming, reports health and undoes them on release", async () => {
  const s = surfaces([health(), health({ id: "clipboard-clear", status: "not-requested" })]);
  const b = await createBridge(handlers, { surfaces: s.port });
  await b.enter();
  expect(await b.state()).toMatchObject({ phase: "Admitting" });
  expect(s.port.mock.calls[0]![0]).toMatchObject({ clipboard: { allowCopy: true } });
  expect(b.lockdown.controlHealth().map(h => h.id)).toEqual(["capture-exclusion", "clipboard-clear"]);
  expect(b.lockdown.observations().filter(o => o.type === "control.status")).toHaveLength(2);
  b.demo.exit(b.demo.state().sessionId);
  expect(s.undo).toHaveBeenCalledTimes(1);
  expect(b.restricted()).toBe(false);
});
it("a failed required control stops entry and rolls everything back", async () => {
  const s = surfaces([health({ required: true, status: "failed" })]);
  const b = await createBridge(handlers, { surfaces: s.port });
  await b.enter();
  expect(await b.state()).toMatchObject({ phase: "Released", reason: "entry-failed", canAnswer: false });
  expect(s.undo).toHaveBeenCalled();
  expect(b.restricted()).toBe(false);
});
it("a failed optional control is reported as reduced protection without blocking entry", async () => {
  const s = surfaces([health({ status: "failed" })]);
  const b = await createBridge(handlers, { surfaces: s.port });
  await b.enter();
  expect(await b.state()).toMatchObject({ phase: "Admitting" });
  expect(b.lockdown.controlHealth()[0]).toMatchObject({ status: "failed", required: false });
});
it("a control that stops holding suspends answering through the coordinator path, and emergency exit still releases when undo throws", async () => {
  const s = surfaces([health()], vi.fn(() => { throw new Error("stuck"); }));
  const b = await createBridge(handlers, { surfaces: s.port });
  await b.enter();
  const st = await b.state();
  await b.invoke(LOCKDOWN_IPC.admission, { requestId: crypto.randomUUID(), lockdownId: st.lockdownId, document: b.evidence(st) });
  expect(b.lockdown.state().phase).toBe("Active");
  s.fail("browser-surfaces");
  expect(b.lockdown.state()).toMatchObject({ phase: "Suspended", canAnswer: false, suspensions: ["required-surface-control-failed"] });
  b.lockdown.emergencyExit(st.lockdownId!);
  expect(b.lockdown.state()).toMatchObject({ phase: "Released" });
  expect(b.restricted()).toBe(false);
});
it("announces blocked app actions without any content and coalesces repeats", async () => {
  const b = await createBridge(handlers, {});
  await b.enter();
  const seen: unknown[] = [];
  b.lockdown.onBlocked(x => seen.push(x));
  b.lockdown.blockedAction("clipboard-paste");
  b.lockdown.blockedAction("clipboard-paste");
  expect(seen).toEqual([{ id: 1, kind: "clipboard-paste", label: "" }]);
  expect(b.lockdown.observations().at(-1)).toMatchObject({ type: "surface.blocked", metadata: { kind: "clipboard-paste" } });
});
