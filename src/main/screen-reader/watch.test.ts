// @vitest-environment node
import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import { describe, expect, it, vi } from "vitest";
import { createScreenReaderWatch } from "./watch";

/** A probe at the process boundary: what it prints, and whether it was told to stop. */
function fakeProbe() {
  const children: { stdout: PassThrough; stdin: PassThrough; emitter: EventEmitter; killed: boolean }[] = [];
  const spawn = vi.fn(() => {
    const emitter = new EventEmitter();
    const child = Object.assign(emitter, { stdout: new PassThrough(), stdin: new PassThrough(), kill: () => { record.killed = true; return true; } });
    const record = { stdout: child.stdout, stdin: child.stdin, emitter, killed: false };
    children.push(record);
    return child as never;
  });
  const print = async (text: string, n = children.length - 1) => { children[n].stdout.write(text); await new Promise(resolve => setImmediate(resolve)); };
  return { spawn, children, print };
}

function setup({ executable = "probe.exe" as string | null, fallback = false } = {}) {
  const probe = fakeProbe();
  const chromium = { on: fallback, changed: undefined as undefined | (() => void) };
  const watch = createScreenReaderWatch({
    executable: () => executable, fallback: () => chromium.on, onFallbackChange: listener => { chromium.changed = listener; }, spawn: probe.spawn,
  });
  const changes: boolean[] = [];
  watch.onChange(active => changes.push(active));
  return { watch, probe, chromium, changes };
}

describe("screen reader watch", () => {
  it("follows the Windows flag the probe reports, and tells subscribers only of changes", async () => {
    const t = setup();
    expect(t.watch.active()).toBe(false);
    await t.probe.print("OFF\r\n");
    await t.probe.print("ON\r\n");
    expect(t.watch.active()).toBe(true);
    await t.probe.print("OFF\nON\n");
    expect(t.changes).toEqual([true, false, true]);
  });

  it("prefers the probe over Chromium's flag, which other screen-reading tools also turn on", async () => {
    const t = setup({ fallback: true });
    await t.probe.print("OFF\n");
    expect(t.watch.active()).toBe(false);
    t.chromium.changed!();
    expect(t.watch.active()).toBe(false);
  });

  it("uses Chromium's flag where there is no probe, and re-reads it when Chromium says it changed", () => {
    const t = setup({ executable: null });
    expect(t.probe.spawn).not.toHaveBeenCalled();
    expect(t.watch.active()).toBe(false);
    t.chromium.on = true; t.chromium.changed!();
    expect(t.watch.active()).toBe(true);
    expect(t.changes).toEqual([true]);
  });

  it("falls back while the probe is unsure", async () => {
    const t = setup({ fallback: true });
    await t.probe.print("UNKNOWN\n");
    expect(t.watch.active()).toBe(true);
  });

  it("drops a probe that prints anything else, and starts it again a few times only", async () => {
    const t = setup({ fallback: true });
    await t.probe.print("OFF\n");
    await t.probe.print("ON; rm -rf\n");
    expect(t.probe.children[0].killed).toBe(true);
    expect(t.watch.active()).toBe(true);
    for (let i = 1; i <= 3; i++) t.probe.children[i].emitter.emit("exit");
    expect(t.probe.spawn).toHaveBeenCalledTimes(4);
  });

  it("drops a probe that floods a line", async () => {
    const t = setup();
    await t.probe.print("O".repeat(100));
    expect(t.probe.children[0].killed).toBe(true);
  });

  it("stops the probe and does not start it again", () => {
    const t = setup();
    t.watch.stop();
    expect(t.probe.children[0].killed).toBe(true);
    t.probe.children[0].emitter.emit("exit");
    expect(t.probe.spawn).toHaveBeenCalledOnce();
  });
});
