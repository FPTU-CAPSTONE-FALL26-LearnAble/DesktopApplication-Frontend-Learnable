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

// Shortcut hook lifecycle against the real helper. These prove self-test, health and teardown without sending real shortcuts;
// that physical Alt+Tab, Windows key and Alt+F4 are suppressed is recorded separately in manual Windows acceptance.
it.skipIf(!runnable)("verifies the shortcut hook without leaving anything installed, then enforces and probes it healthy", async () => {
  const checked = await source().openInput({ lifetimeMs: 20000, onLost() {} });
  try {
    expect(await checked.check()).toBe(true);
    // A check removes its pass-through hook, so there is nothing left to probe.
    expect((await checked.probe()).healthy).toBe(false);
  } finally { checked.close(); }
  const enforced = await source().openInput({ lifetimeMs: 20000, onLost() {} });
  try {
    expect(await enforced.enforce()).toBe(true);
    for (let i = 0; i < 3; i++) expect(await enforced.probe()).toEqual({ healthy: true, events: [] });
    // Reinstating the same hook is idempotent: still exactly one healthy hook.
    expect(await enforced.enforce()).toBe(true);
    expect((await enforced.probe()).healthy).toBe(true);
    // Passing an unowned/nonexistent HWND for fullscreen edge-gesture blocking is best-effort and never breaks enforcement.
    expect(await enforced.enforce(12345n)).toBe(true);
    expect((await enforced.probe()).healthy).toBe(true);
  } finally { enforced.close(); }
});

function raw() {
  const child = spawn(executable, [], { stdio: ["pipe", "pipe", "ignore"], windowsHide: true });
  started.push(child);
  const secret = "b".repeat(64);
  const lines: string[] = [];
  let tail = "";
  child.stdout!.on("data", d => { tail += d.toString(); const parts = tail.split("\n"); tail = parts.pop()!; lines.push(...parts.map(l => l.trim())); });
  const exited = new Promise<number | null>(resolve => child.once("exit", code => resolve(code)));
  const until = async (predicate: () => boolean, ms = 4000) => { for (let waited = 0; waited < ms && !predicate(); waited += 20) await wait(20); return predicate(); };
  return { child, secret, lines, exited, until, send: (text: string) => child.stdin!.write(text + "\n") };
}

it.skipIf(!runnable)("removes the hook with the companion when the owning pipe closes", async () => {
  const c = raw();
  c.send(`ARM ${c.secret} ${process.pid} 60000`);
  expect(await c.until(() => c.lines.includes(`READY ${c.secret}`))).toBe(true);
  c.send(`INPUT ${c.secret} 1 enforce`);
  expect(await c.until(() => c.lines.includes("INPUTREADY 1 ok"))).toBe(true);
  c.child.stdin!.end();
  expect(await Promise.race([c.exited, wait(3000).then(() => "still-running")])).toBe(70);
});

it.skipIf(!runnable)("removes an enforcing hook by itself when the owner stops probing", async () => {
  const c = raw();
  c.send(`ARM ${c.secret} ${process.pid} 60000`);
  expect(await c.until(() => c.lines.includes(`READY ${c.secret}`))).toBe(true);
  c.send(`INPUT ${c.secret} 1 enforce`);
  expect(await c.until(() => c.lines.includes("INPUTREADY 1 ok"))).toBe(true);
  // A hung main never probes again; the companion must not keep restricting keys until the lease ends.
  expect(await Promise.race([c.exited, wait(9000).then(() => "still-running")])).toBe(72);
}, 15000);

it.skipIf(!runnable)("ends an enforcing companion with its lease", async () => {
  const lostFlag = { lost: 0 };
  const session = await source().openInput({ lifetimeMs: 1000, onLost: () => { lostFlag.lost++; } });
  expect(await session.enforce()).toBe(true);
  await wait(1800);
  expect(lostFlag.lost).toBe(1);
  await expect(session.probe()).rejects.toThrow();
});

it.skipIf(!runnable)("rejects malformed HWND arguments on INPUT commands", async () => {
  for (const command of ["INPUT {s} 1 enforce 0", "INPUT {s} 1 enforce -5", "INPUT {s} 1 check 12345", "INPUT {s} 1 restore 12345"]) {
    const c = raw();
    c.send(`ARM ${c.secret} ${process.pid} 10000`);
    expect(await c.until(() => c.lines.includes(`READY ${c.secret}`))).toBe(true);
    c.send(command.replace("{s}", c.secret));
    expect(await Promise.race([c.exited, wait(3000).then(() => "still-running")])).toBe(70);
  }
});

it.skipIf(!runnable)("completes touchpad restore command cleanly without installing a hook", async () => {
  const session = await source().openInput({ lifetimeMs: 10000, onLost() {} });
  try {
    expect(await session.restore!()).toBe(true);
    expect((await session.probe()).healthy).toBe(false);
  } finally { session.close(); }
});
