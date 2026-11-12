// @vitest-environment node
import { randomUUID } from "node:crypto";
import { expect, it, vi } from "vitest";
import type { IpcMainInvokeEvent } from "electron";
import { LOCKDOWN_IPC } from "@shared/contracts/lockdown";
import { createBridge } from "../lockdown/test-bridge";
import { AUDIT_CAP_BYTES, createAuditStore, type AuditFiles } from "./store";

const handlers = vi.hoisted(() => new Map<string, (e: IpcMainInvokeEvent, ...args: unknown[]) => unknown>());
vi.mock("electron", () => ({ ipcMain: { handle: (n: string, h: (e: IpcMainInvokeEvent, ...a: unknown[]) => unknown) => handlers.set(n, h), on() {} } }));

const DAY = 86_400_000;
/** In-memory disk at the external storage boundary; failures are switchable. */
function disk() {
  const files = new Map<string, string>();
  const fault = { append: false, write: false };
  const value: AuditFiles = {
    list: () => [...files].map(([name, text]) => ({ name, bytes: Buffer.byteLength(text) })),
    read: name => files.get(name),
    append(name, text) { if (fault.append) throw new Error("disk full"); files.set(name, (files.get(name) ?? "") + text); },
    write(name, text) { if (fault.write) throw new Error("disk full"); files.set(name, text); },
    remove: name => { files.delete(name); },
  };
  const bytes = () => [...files.values()].reduce((n, t) => n + Buffer.byteLength(t), 0);
  return { files, fault, value, bytes };
}
function clocks(start = Date.UTC(2026, 10, 12)) {
  const c = { wall: start, mono: 0 };
  return { c, now: () => c.wall, monotonicNow: () => c.mono, tick: (ms: number) => { c.wall += ms; c.mono += ms; } };
}
type Bridge = Awaited<ReturnType<typeof createBridge>>;
async function admit(b: Bridge) {
  await b.enter();
  const s = await b.state();
  await b.invoke(LOCKDOWN_IPC.admission, { requestId: randomUUID(), lockdownId: s.lockdownId, document: b.evidence(s) });
  return s;
}
const exit = (b: Bridge, id: string | null) => b.invoke(LOCKDOWN_IPC.exit, { requestId: randomUUID(), lockdownId: id });

it("persists the lifecycle with identity, bindings, increasing sequence and attributed sources", async () => {
  const d = disk(), k = clocks();
  const audit = createAuditStore(d.value, k);
  const b = await createBridge(handlers, { audit });
  const s = await admit(b);
  b.lockdown.observeProcesses({ verdict: "compliant", applications: [] });
  await exit(b, s.lockdownId);
  const { events } = audit.snapshot();
  expect(events.map(e => e.type)).toEqual(expect.arrayContaining(["Pre-flight", "Arming", "Admitting", "Active", "process.changed", "emergency-exit", "Released", "recovery.released"]));
  expect(events.map(e => e.sequence)).toEqual([...events.keys()]);
  expect(new Set(events.map(e => e.eventId)).size).toBe(events.length);
  expect(events.find(e => e.type === "Active")).toMatchObject({ schema: "learnable.security-audit", schemaVersion: 1, lockdownId: s.lockdownId, attemptId: "attempt-1", sessionId: "session-1", policyId: "policy-1", policyVersion: 1, source: "main" });
  expect(events.find(e => e.type === "process.changed")).toMatchObject({ source: "native", assurance: "reported" });
  expect(b.lockdown.state().securityLogging).toMatchObject({ status: "recording" });
});

it("records recovery lifecycle with its reason", async () => {
  const audit = createAuditStore(disk().value, clocks());
  const b = await createBridge(handlers, { audit });
  await admit(b);
  b.demo.exit(b.demo.state().sessionId);
  expect(audit.snapshot().events.find(e => e.type === "recovery.released")).toMatchObject({ source: "main", metadata: { reason: "emergency-exit" } });
});

it("separates reported observations from confirmed suppression and redacts URL secrets", async () => {
  const audit = createAuditStore(disk().value, clocks());
  const b = await createBridge(handlers, { audit });
  await b.enter();
  b.lockdown.blockedAction("clipboard-paste");
  b.lockdown.blocked("navigation", "https://user:pw@example.com/path?token=SECRET#frag");
  const events = audit.snapshot().events;
  expect(JSON.stringify(events)).not.toMatch(/SECRET|user:pw|frag/);
  const blocked = events.filter(e => e.type.endsWith(".blocked"));
  expect(blocked.map(e => e.type)).toEqual(["surface.blocked", "navigation.blocked"]);
  expect(blocked.every(e => e.assurance === "confirmed")).toBe(true);
});

it("never stores keystrokes, clipboard, credentials or answer text and bounds metadata", () => {
  const audit = createAuditStore(disk().value, clocks());
  audit.append({ type: "probe", source: "renderer", metadata: { keystrokes: "abc", clipboardText: "secret", answerText: "42", password: "p", token: "t", Authorization: "a", note: "see https://x.test/a?q=1#h now", long: "z".repeat(5000) } });
  const [event] = audit.snapshot().events;
  expect(event.source).toBe("renderer");
  expect(Object.keys(event.metadata!).sort()).toEqual(["long", "note"]);
  expect(event.metadata!.note).toBe("see https://x.test/a now");
  expect(event.metadata!.long.length).toBeLessThan(250);
});

it("orders by sequence and records a clock change without trusting wall time", () => {
  const k = clocks();
  const audit = createAuditStore(disk().value, k);
  audit.append({ type: "a", source: "main" });
  k.c.wall += 3_600_000; k.c.mono += 10;
  audit.append({ type: "b", source: "main" });
  k.c.wall -= 7_200_000; k.c.mono += 10;
  audit.append({ type: "c", source: "main" });
  const { events } = audit.snapshot();
  expect(events.map(e => e.type)).toEqual(["a", "clock.changed", "b", "clock.changed", "c"]);
  expect(events.map(e => e.sequence)).toEqual([0, 1, 2, 3, 4]);
  const elapsed = events.map(e => e.elapsedMs);
  expect(elapsed).toEqual([...elapsed].sort((x, y) => x - y));
});

it("expires audit data after seven days and discloses it as a gap", () => {
  const k = clocks();
  const audit = createAuditStore(disk().value, k);
  audit.append({ type: "old", source: "main" });
  k.tick(6 * DAY);
  audit.append({ type: "recent", source: "main" });
  expect(audit.snapshot().events.map(e => e.type)).toEqual(["old", "recent"]);
  k.tick(DAY + 1000);
  audit.append({ type: "new", source: "main" });
  const snap = audit.snapshot();
  expect(snap.events.map(e => e.type)).toEqual(["recent", "new"]);
  expect(snap.gaps).toEqual([{ fromSequence: 0, toSequence: 0, count: 1, reason: "expired" }]);
});

it("holds the 10,000,000-byte cap across all files, evicting oldest unuploaded data with gap accounting", () => {
  const d = disk(), k = clocks();
  const audit = createAuditStore(d.value, k);
  const filler = "x".repeat(150);
  const total = 70_000;
  for (let n = 0; n < total; n++) {
    audit.append({ type: "bulk", source: "native", metadata: { filler } });
    k.tick(1);
    if (n % 5000 === 0) expect(d.bytes()).toBeLessThanOrEqual(AUDIT_CAP_BYTES);
  }
  expect(d.bytes()).toBeLessThanOrEqual(AUDIT_CAP_BYTES);
  const snap = audit.snapshot();
  const dropped = snap.gaps.reduce((s, g) => s + g.count, 0);
  expect(dropped).toBeGreaterThan(0);
  expect(snap.events.length + dropped).toBe(total);
  expect(snap.events.at(-1)!.sequence).toBe(total - 1);
  expect(snap.gaps[0].fromSequence).toBe(0);
  expect(audit.status().droppedEvents).toBe(dropped);
}, 60_000);

it("keeps gap accounting bounded inside the cap under heavy eviction", () => {
  const d = disk(), k = clocks();
  const audit = createAuditStore(d.value, { ...k, capBytes: 6000, reserveBytes: 2000, segmentBytes: 600, maxGaps: 4 });
  for (let i = 0; i < 400; i++) { audit.append({ type: "bulk", source: "main" }); k.tick(1); }
  const snap = audit.snapshot();
  expect(d.bytes()).toBeLessThanOrEqual(6000);
  expect(snap.gaps.length).toBeLessThanOrEqual(4);
  expect(snap.events.length + snap.gaps.reduce((s, g) => s + g.count, 0)).toBe(400);
});

it("reports degraded logging on total write failure and discloses known gaps after recovery", () => {
  const d = disk();
  const audit = createAuditStore(d.value, clocks());
  audit.append({ type: "before", source: "main" });
  d.fault.append = true;
  audit.append({ type: "lost-1", source: "main" });
  audit.append({ type: "lost-2", source: "main" });
  expect(audit.status()).toMatchObject({ status: "degraded", unrecordedEvents: 2 });
  d.fault.append = false;
  audit.append({ type: "after", source: "main" });
  const snap = audit.snapshot();
  expect(audit.status()).toMatchObject({ status: "recording", unrecordedEvents: 0 });
  expect(snap.events.map(e => e.type)).toEqual(["before", "after", "evidence.gap"]);
  expect(snap.events.at(-1)!.metadata).toMatchObject({ from: "1", to: "2", count: "2", reason: "write-failed" });
  expect(snap.gaps).toEqual([{ fromSequence: 1, toSequence: 2, count: 2, reason: "write-failed" }]);
});

it("survives restart with continuing sequences", () => {
  const d = disk(), k = clocks();
  createAuditStore(d.value, k).append({ type: "one", source: "main" });
  const again = createAuditStore(d.value, k);
  again.append({ type: "two", source: "main" });
  expect(again.snapshot().events.map(e => [e.type, e.sequence])).toEqual([["one", 0], ["two", 1]]);
});

it("keeps emergency release available when audit storage is full or unwritable", async () => {
  const d = disk();
  d.fault.append = true; d.fault.write = true;
  const b = await createBridge(handlers, { audit: createAuditStore(d.value, clocks()) });
  const s = await admit(b);
  expect(b.lockdown.state()).toMatchObject({ phase: "Active", securityLogging: { status: "degraded" } });
  await exit(b, s.lockdownId);
  expect(b.lockdown.state()).toMatchObject({ phase: "Released", reason: "emergency-exit" });
  expect(b.restricted()).toBe(false);
});

it("keeps emergency release available when the audit port itself throws", async () => {
  const audit = { append() { throw new Error("boom"); }, status() { throw new Error("boom"); } };
  const b = await createBridge(handlers, { audit });
  const s = await admit(b);
  await exit(b, s.lockdownId);
  expect(b.lockdown.state().phase).toBe("Released");
  expect(b.restricted()).toBe(false);
});
