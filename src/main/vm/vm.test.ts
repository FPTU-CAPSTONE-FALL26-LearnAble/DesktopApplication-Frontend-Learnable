// @vitest-environment node
import { expect, it, vi } from "vitest";
import type { IpcMainInvokeEvent } from "electron";
import { createBridge } from "../lockdown/test-bridge";
import { createVmObserver, type VmReading, type VmSource } from "./observer";

const handlers = vi.hoisted(() => new Map<string, (e: IpcMainInvokeEvent, ...args: unknown[]) => unknown>());
vi.mock("electron", () => ({ ipcMain: { handle: (n: string, h: (e: IpcMainInvokeEvent, ...a: unknown[]) => unknown) => handlers.set(n, h), on() {} } }));

function source(reading: VmReading | Error) {
  const state = { reading, reads: 0 };
  const vm: VmSource = { async read() { state.reads++; if (state.reading instanceof Error) throw state.reading; return state.reading; } };
  return { vm, state };
}
async function setup(reading: VmReading | Error, required = true) {
  const s = source(reading);
  const bridge = await createBridge(handlers, { required: required ? ["vm-detection"] : [], vm: s.vm });
  return { ...bridge, s };
}
const none: VmReading = { indicators: [], complete: true };

it("blocks entry when a virtual machine indicator is detected, whether or not the capability is required", async () => {
  for (const required of [true, false]) {
    const b = await setup({ indicators: ["firmware-vendor"], complete: true }, required);
    expect(await b.enter()).toMatchObject({ ok: true, state: { phase: "Released", reason: "entry-failed" } });
    expect(b.restricted()).toBe(false);
  }
});

it("lets entry proceed when probes complete and find nothing, without calling it proof", async () => {
  const b = await setup(none);
  expect(await b.enter()).toMatchObject({ state: { phase: "Admitting" } });
});

it("treats incomplete probes as unknown: required blocks entry, optional only warns", async () => {
  const incomplete: VmReading = { indicators: [], complete: false };
  expect(await (await setup(incomplete)).enter()).toMatchObject({ state: { phase: "Released", reason: "entry-failed" } });
  expect(await (await setup(incomplete, false)).enter()).toMatchObject({ state: { phase: "Admitting" } });
});

it("treats a failed companion read as unknown, never as not detected", async () => {
  expect(await (await setup(new Error("companion unavailable"))).enter()).toMatchObject({ state: { phase: "Released", reason: "entry-failed" } });
  expect(await (await setup(new Error("companion unavailable"), false)).enter()).toMatchObject({ state: { phase: "Admitting" } });
});

it("rechecks at entry: a virtual machine that appears after pre-flight blocks entry", async () => {
  const b = await setup(none);
  b.s.state.reading = { indicators: ["guest-driver"], complete: true };
  expect(await b.enter()).toMatchObject({ state: { phase: "Released", reason: "entry-failed" } });
  expect(b.s.state.reads).toBeGreaterThan(1);
});

it("treats an indicator kind outside the documented allowlist as unknown, not as detected or clear", async () => {
  const b = await setup({ indicators: ["serial-number-123" as never], complete: true });
  expect(await b.enter()).toMatchObject({ state: { phase: "Released", reason: "entry-failed" } });
});

it("explains limits without presenting non-detection as proof, and reports only coarse indicator counts", async () => {
  const clear = await createVmObserver(source(none).vm).assess();
  expect(clear).toMatchObject({ verdict: "not-detected", observation: { status: "pass", forbidden: false } });
  expect(clear.observation.detail).toMatch(/heuristic/i);
  expect(clear.observation.detail).toMatch(/not proof/i);
  const found = await createVmObserver(source({ indicators: ["firmware-vendor", "guest-driver"], complete: true }).vm).assess();
  expect(found).toMatchObject({ verdict: "detected", observation: { status: "fail", forbidden: true } });
  expect(found.observation.detail).toMatch(/2 indicators/);
  expect(found.observation.detail).toMatch(/mistake|evaded|misjudge/i);
  const unknown = await createVmObserver(source(new Error("x")).vm).assess();
  expect(unknown).toMatchObject({ verdict: "unknown", observation: { status: "unknown", forbidden: false } });
});
