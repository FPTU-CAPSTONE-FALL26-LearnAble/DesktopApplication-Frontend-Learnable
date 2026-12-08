// @vitest-environment node
import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import { expect, it } from "vitest";
import { createCompanionSource } from "./companion";

const secret = "c".repeat(64);
/** A fake companion process on in-memory pipes; the real client, parser and framing are exercised. */
function fakeChild() {
  const stdin = new PassThrough(), stdout = new PassThrough();
  const child = Object.assign(new EventEmitter(), { stdin, stdout, kill() { child.emit("exit"); } });
  const received: string[] = [];
  let tail = "";
  stdin.on("data", (d: Buffer) => { tail += d.toString(); const parts = tail.split("\n"); tail = parts.pop()!; received.push(...parts); });
  return { child, received, say: (text: string) => stdout.write(text + "\n") };
}
function setup() {
  const f = fakeChild();
  const spawned: { file: string; args: string[] }[] = [];
  const source = createCompanionSource({ executable: () => "C:\\App\\companion.exe", mainPid: 4242, secret: () => secret, spawn: ((file: string, args: string[]) => { spawned.push({ file, args }); return f.child; }) as never });
  return { ...f, source, spawned };
}
const tick = () => new Promise(resolve => setTimeout(resolve, 10));

it("launches only the fixed executable with no arguments and arms it with the owning pid, secret and bounded lifetime", async () => {
  const s = setup();
  const opening = s.source.open(["game.exe", "chat.exe"], { lifetimeMs: 99_999_999, onLost() {} });
  await tick();
  expect(s.spawned).toEqual([{ file: "C:\\App\\companion.exe", args: [] }]);
  expect(s.received).toEqual([`ARM ${secret} 4242 21600000`]);
  s.say(`READY ${secret}`);
  await opening;
  await tick();
  expect(s.received.slice(1)).toEqual([`FORBID ${secret} 1 game.exe`, `FORBID ${secret} 2 chat.exe`]);
});

it("returns only matches for requested names with their identity", async () => {
  const s = setup();
  const opening = s.source.open(["game.exe"], { lifetimeMs: 60000, onLost() {} });
  await tick(); s.say(`READY ${secret}`);
  const session = await opening;
  const scanning = session.scan();
  await tick();
  expect(s.received.at(-1)).toBe(`SCAN ${secret} 2`);
  s.say("MATCH 2 Game.exe verified"); s.say("DONE 2");
  expect(await scanning).toEqual([{ name: "Game.exe", identity: "verified" }]);
});

it("rejects an open when the companion does not authenticate with the per-launch secret", async () => {
  const s = setup();
  const opening = s.source.open(["game.exe"], { lifetimeMs: 60000, onLost() {} });
  await tick(); s.say(`READY ${"d".repeat(64)}`);
  await expect(opening).rejects.toThrow();
});

it("treats an unrequested name, a wrong sequence, an unknown message or oversized output as a lost companion", async () => {
  for (const bad of ["MATCH 2 other.exe verified", "MATCH 9 game.exe verified", "DONE 9", "WHATEVER", "x".repeat(300), "MATCH 2 game.exe maybe"]) {
    const s = setup();
    let lost = 0;
    const opening = s.source.open(["game.exe"], { lifetimeMs: 60000, onLost: () => { lost++; } });
    await tick(); s.say(`READY ${secret}`);
    const session = await opening;
    const scanning = session.scan(); scanning.catch(() => {});
    await tick(); s.say(bad);
    await expect(scanning).rejects.toThrow();
    expect(lost).toBe(1);
    await expect(session.scan()).rejects.toThrow();
  }
});

it("reports an unexpected exit as a loss and closes cleanly without a loss report when released", async () => {
  const s = setup();
  let lost = 0;
  const opening = s.source.open(["game.exe"], { lifetimeMs: 60000, onLost: () => { lost++; } });
  await tick(); s.say(`READY ${secret}`);
  await opening;
  s.child.emit("exit");
  expect(lost).toBe(1);
  const t = setup();
  let lostAfterClose = 0;
  const opened = t.source.open(["game.exe"], { lifetimeMs: 60000, onLost: () => { lostAfterClose++; } });
  await tick(); t.say(`READY ${secret}`);
  (await opened).close();
  t.child.emit("exit");
  expect(lostAfterClose).toBe(0);
  expect(t.received.at(-1)).toBe(`RELEASE ${secret} 0`);
});

it("refuses to launch for names it could not pass safely, so no arbitrary text reaches the companion", async () => {
  const s = setup();
  for (const names of [[], ["..\\x.exe"], ["a b.exe"], ["game.exe\nSCAN"]]) {
    await expect(s.source.open(names, { lifetimeMs: 1000, onLost() {} })).rejects.toThrow();
  }
  expect(s.spawned).toEqual([]);
});

it("reads VM markers once over the authenticated channel and releases the companion", async () => {
  const s = setup();
  const reading = s.source.read();
  await tick(); s.say(`READY ${secret}`); await tick();
  expect(s.received).toEqual([`ARM ${secret} 4242 10000`, `VM ${secret} 1`]);
  s.say("VMSIGNAL 1 firmware-vendor"); s.say("VMSIGNAL 1 firmware-vendor"); s.say("VMDONE 1 complete");
  expect(await reading).toEqual({ indicators: ["firmware-vendor"], complete: true });
  await tick();
  expect(s.received.at(-1)).toBe(`RELEASE ${secret} 0`);
});

it("reports an incomplete VM read as incomplete", async () => {
  const s = setup();
  const reading = s.source.read();
  await tick(); s.say(`READY ${secret}`); await tick();
  s.say("VMDONE 1 incomplete");
  expect(await reading).toEqual({ indicators: [], complete: false });
});

it("fails a VM read on undocumented indicators, wrong sequence or process messages", async () => {
  for (const bad of ["VMSIGNAL 1 serial-number", "VMSIGNAL 2 guest-driver", "VMDONE 2 complete", "MATCH 1 game.exe verified", "VMDONE 1 maybe"]) {
    const s = setup();
    const reading = s.source.read();
    await tick(); s.say(`READY ${secret}`); await tick();
    s.say(bad);
    await expect(reading).rejects.toThrow();
  }
});

it("fails a VM read when the companion does not authenticate", async () => {
  const s = setup();
  const reading = s.source.read();
  await tick(); s.say(`READY ${"d".repeat(64)}`);
  await expect(reading).rejects.toThrow();
});

async function openInput(s: ReturnType<typeof setup>, lifetimeMs = 60000) {
  const opening = s.source.openInput({ lifetimeMs, onLost() {} });
  await tick(); s.say(`READY ${secret}`);
  return opening;
}

it("asks the companion to check, enforce and probe the shortcut hook with bounded, sequenced messages", async () => {
  const s = setup();
  const session = await openInput(s);
  const check = session.check(); await tick();
  expect(s.received.at(-1)).toBe(`INPUT ${secret} 1 check`);
  s.say("INPUTREADY 1 ok");
  expect(await check).toBe(true);
  const enforce = session.enforce(); await tick();
  expect(s.received.at(-1)).toBe(`INPUT ${secret} 2 enforce`);
  s.say("INPUTREADY 2 failed");
  expect(await enforce).toBe(false);
  const enforceWithHwnd = session.enforce(0x123456n); await tick();
  expect(s.received.at(-1)).toBe(`INPUT ${secret} 3 enforce 1193046`);
  s.say("INPUTREADY 3 ok");
  expect(await enforceWithHwnd).toBe(true);
  const restore = session.restore!(); await tick();
  expect(s.received.at(-1)).toBe(`INPUT ${secret} 4 restore`);
  s.say("INPUTREADY 4 ok");
  expect(await restore).toBe(true);
  const probe = session.probe(); await tick();
  expect(s.received.at(-1)).toBe(`INPUTPROBE ${secret} 5`);
  s.say("INPUTEVENT 5 blocked alt-tab 2"); s.say("INPUTEVENT 5 observed task-manager 1"); s.say("INPUTDONE 5 healthy");
  expect(await probe).toEqual({ healthy: true, events: [{ disposition: "blocked", kind: "alt-tab", count: 2 }, { disposition: "observed", kind: "task-manager", count: 1 }] });
  s.say("INPUTREADY 9 ok");
});

it("reports an unhealthy hook and releases the companion, which removes the hook with it", async () => {
  const s = setup();
  const session = await openInput(s);
  const probe = session.probe(); await tick();
  s.say("INPUTDONE 1 unhealthy");
  expect(await probe).toEqual({ healthy: false, events: [] });
  session.close(); session.close();
  expect(s.received.filter(m => m.startsWith("RELEASE"))).toHaveLength(1);
});

it("treats undocumented shortcut names, a blocked/observed mismatch, wrong sequence or foreign messages as a lost companion", async () => {
  for (const bad of ["INPUTEVENT 1 blocked task-manager 1", "INPUTEVENT 1 observed alt-tab 1", "INPUTEVENT 1 blocked key-a 1", "INPUTEVENT 2 blocked alt-tab 1", "INPUTDONE 2 healthy", "INPUTDONE 1 maybe", "MATCH 1 game.exe verified", "INPUTREADY 1 ok"]) {
    const s = setup();
    let lost = 0;
    const opening = s.source.openInput({ lifetimeMs: 60000, onLost: () => { lost++; } });
    await tick(); s.say(`READY ${secret}`);
    const session = await opening;
    const probe = session.probe(); probe.catch(() => {});
    await tick(); s.say(bad);
    await expect(probe).rejects.toThrow();
    expect(lost).toBe(1);
  }
});

it("treats an unexpected exit of the hook companion as a loss and fails pending requests", async () => {
  const s = setup();
  let lost = 0;
  const opening = s.source.openInput({ lifetimeMs: 60000, onLost: () => { lost++; } });
  await tick(); s.say(`READY ${secret}`);
  const session = await opening;
  const enforce = session.enforce(); enforce.catch(() => {});
  await tick();
  s.child.emit("exit");
  await expect(enforce).rejects.toThrow();
  expect(lost).toBe(1);
});

it("rejects an unauthenticated hook companion", async () => {
  const s = setup();
  const opening = s.source.openInput({ lifetimeMs: 60000, onLost() {} });
  await tick(); s.say(`READY ${"d".repeat(64)}`);
  await expect(opening).rejects.toThrow();
});
