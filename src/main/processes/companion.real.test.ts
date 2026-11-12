// @vitest-environment node
import { spawn, type ChildProcess } from "node:child_process";
import { copyFileSync, existsSync, mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, expect, it } from "vitest";
import { createCompanionSource } from "./companion";

// Real standard-user companion process. Skipped where the helper has not been built (run `npm run build:watchdog`).
const executable = path.resolve("out/companion/LearnAble.ExamCompanion.exe");
const runnable = process.platform === "win32" && existsSync(executable);
const dir = runnable ? mkdtempSync(path.join(os.tmpdir(), "learnable-companion-")) : "";
const started: ChildProcess[] = [];
afterAll(() => { for (const c of started) c.kill(); if (dir) { try { rmSync(dir, { recursive: true, force: true }); } catch { /* A still-exiting probe can hold its file briefly. */ } } });

/** A harmless stand-in outside the OS directory: a renamed copy of the system ping utility. */
function probe(name: string) {
  const file = path.join(dir, name);
  copyFileSync(path.join(process.env.SystemRoot ?? "C:\\Windows", "System32", "PING.EXE"), file);
  const child = spawn(file, ["-n", "40", "127.0.0.1"], { stdio: "ignore", windowsHide: true });
  started.push(child);
  return child;
}
const source = () => createCompanionSource({ executable: () => executable });
const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

it.skipIf(!runnable)("verifies a running forbidden application by exact image name, ignores unrelated ones, and never closes anything", async () => {
  const child = probe("lockdown-probe.exe");
  await wait(300);
  const session = await source().open(["lockdown-probe.exe", "absent-app.exe", "ping.exe"], { lifetimeMs: 20000, onLost() {} });
  try {
    // ping.exe is also running from the OS directory here and must never be reported: it is an operating-system component.
    expect(await session.scan()).toEqual([{ name: "lockdown-probe.exe", identity: "verified" }]);
    expect(child.exitCode).toBeNull();
    child.kill();
    await new Promise(resolve => child.once("exit", resolve));
    expect(await session.scan()).toEqual([]);
  } finally { session.close(); }
});

it.skipIf(!runnable)("ends by itself when its lease expires and reports the loss", async () => {
  let lost = 0;
  const session = await source().open(["absent-app.exe"], { lifetimeMs: 1000, onLost: () => { lost++; } });
  await wait(1800);
  expect(lost).toBe(1);
  await expect(session.scan()).rejects.toThrow();
});

it.skipIf(!runnable)("refuses to serve a client that is not its launching parent", async () => {
  // Arm it from this process while claiming a different owner pid: the companion must exit instead of answering.
  const child = spawn(executable, [], { stdio: ["pipe", "pipe", "ignore"], windowsHide: true });
  started.push(child);
  let output = "";
  child.stdout!.on("data", d => { output += d.toString(); });
  child.stdin!.write(`ARM ${"a".repeat(64)} ${process.pid + 1} 5000\n`);
  await new Promise(resolve => child.once("exit", resolve));
  expect(output).not.toContain("READY");
  expect(child.exitCode).toBe(70);
});

it.skipIf(!runnable)("answers a VM read with only documented marker kinds and a completeness flag", async () => {
  const reading = await source().read();
  // The environment decides whether markers exist; the shape and vocabulary are what is guaranteed.
  expect(typeof reading.complete).toBe("boolean");
  for (const indicator of reading.indicators) expect(["firmware-vendor", "system-model", "guest-driver"]).toContain(indicator);
  console.info(`VM probe on this machine: ${JSON.stringify(reading)}`);
});
