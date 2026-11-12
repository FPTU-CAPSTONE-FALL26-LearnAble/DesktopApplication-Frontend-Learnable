// @vitest-environment node
import { randomUUID } from "node:crypto";
import { expect, it, vi } from "vitest";
import type { IpcMainInvokeEvent } from "electron";
import { LOCKDOWN_IPC } from "@shared/contracts/lockdown";
import type { AuditIngestionClient } from "@shared/contracts/audit-ingestion";
import { createBridge } from "../lockdown/test-bridge";
import { createAuditStore, type AuditFiles } from "./store";
import { createAuditUploader } from "./uploader";
import { createIngestionFixture } from "./ingestion-fixture";

const handlers = vi.hoisted(() => new Map<string, (e: IpcMainInvokeEvent, ...args: unknown[]) => unknown>());
vi.mock("electron", () => ({ ipcMain: { handle: (n: string, h: (e: IpcMainInvokeEvent, ...a: unknown[]) => unknown) => handlers.set(n, h), on() {} } }));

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
  return { files, fault, value };
}
/** Manual clocks and a manual retry scheduler at the external boundaries. */
function world(options: { credential?: string | undefined; capBytes?: number; reserveBytes?: number; segmentBytes?: number } = {}) {
  const c = { wall: Date.UTC(2026, 10, 12), mono: 0 };
  const d = disk();
  const timers: { at: number; fn: () => void; live: boolean }[] = [];
  const grant = { lockdownId: "", live: () => "", sessionId: undefined as string | undefined, attemptId: undefined as string | undefined };
  const server = createIngestionFixture({ now: () => 5_000_000 + c.mono, authorize: cred => cred === "good" ? { examId: "exam-1", lockdownId: grant.lockdownId || grant.live(), sessionId: grant.sessionId, attemptId: grant.attemptId } : undefined });
  const net = { up: true, loseAck: 0 };
  let credential: string | undefined = "credential" in options ? options.credential : "good";
  const client: AuditIngestionClient = {
    async submit(cred, batch) {
      if (!net.up) throw new Error("offline");
      const reply = await server.client.submit(cred, batch);
      if (net.loseAck > 0) { net.loseAck--; throw new Error("connection reset after delivery"); }
      return reply;
    },
  };
  const store = createAuditStore(d.value, { now: () => c.wall, monotonicNow: () => c.mono, capBytes: options.capBytes, reserveBytes: options.reserveBytes, segmentBytes: options.segmentBytes });
  const uploader = createAuditUploader({
    store, client, credential: () => credential, random: () => 0.5, baseDelayMs: 1000, maxDelayMs: 8000,
    schedule: (fn, ms) => { const t = { at: c.mono + ms, fn, live: true }; timers.push(t); return () => { t.live = false; }; },
  });
  const advance = async (ms: number) => {
    c.mono += ms; c.wall += ms;
    for (const t of timers.filter(t => t.live && t.at <= c.mono)) { t.live = false; t.fn(); }
    await settle();
  };
  return { c, d, store, uploader, server, grant, net, advance, setCredential: (v: string | undefined) => { credential = v; }, retries: () => timers.filter(t => t.live).length };
}
const settle = async () => { for (let i = 0; i < 40; i++) await new Promise<void>(r => setImmediate(r)); };
type Bridge = Awaited<ReturnType<typeof createBridge>>;
type World = ReturnType<typeof world>;
async function admit(b: Bridge, w: World) {
  await b.enter();
  const s = await b.state();
  w.grant.sessionId = "session-1"; w.grant.attemptId = "attempt-1";
  await b.invoke(LOCKDOWN_IPC.admission, { requestId: randomUUID(), lockdownId: s.lockdownId, document: b.evidence(s) });
  return s;
}
/** The credential follows the live lockdown unless a test pins it to something else. */
const bridge = async (w: World) => { const b = await createBridge(handlers, { audit: w.store, upload: w.uploader }); w.grant.live = () => b.lockdown.state().lockdownId ?? ""; return b; };
const exit = (b: Bridge, id: string | null) => b.invoke(LOCKDOWN_IPC.exit, { requestId: randomUUID(), lockdownId: id });

it("delivers lifecycle evidence with source attribution, local sequence and separate server receipt times", async () => {
  const w = world(), b = await bridge(w);
  const s = await admit(b, w);
  b.lockdown.observeProcesses({ verdict: "compliant", applications: [] });
  await settle();
  const view = w.server.review(s.lockdownId!);
  const sequences = view.received.map(r => r.sequence);
  expect(sequences).toEqual([...sequences].sort((a, c) => a - c));
  expect(view.received.map(r => r.type)).toEqual(expect.arrayContaining(["Arming", "Admitting", "Active"]));
  expect(view.received.find(r => r.type === "process.changed")).toMatchObject({ source: "native" });
  expect(view.received.find(r => r.type === "Active")).toMatchObject({ source: "main" });
  expect(view.received[0].receivedAt).toBeGreaterThanOrEqual(5_000_000);
  expect(view.received[0].reportedUtc).toMatch(/^2026-11-12T/);
  expect(view.received[0].receivedAt).not.toBe(Date.parse(view.received[0].reportedUtc));
  expect(view.unexplained).toEqual([]);
  expect(w.uploader.status()).toMatchObject({ state: "up-to-date", unacknowledgedEvents: 0 });
  expect(b.lockdown.state().securityLogging?.upload).toMatchObject({ state: "up-to-date", lostBeforeUpload: 0 });
});

it("keeps recording while offline, then delivers once after reconnect with backoff and no duplicates", async () => {
  const w = world(), b = await bridge(w);
  w.net.up = false;
  const s = await admit(b, w);
  await settle();
  expect(w.server.review(s.lockdownId!).received).toEqual([]);
  expect(w.uploader.status()).toMatchObject({ state: "retrying" });
  expect(w.store.snapshot().events.some(e => e.type === "upload.failed")).toBe(true);
  expect(b.lockdown.state()).toMatchObject({ phase: "Active", canAnswer: true });
  const tries = w.server.deliveries;
  await w.advance(500); // before the first backoff expires nothing is sent
  expect(w.server.deliveries).toBe(tries);
  await w.advance(600); await w.advance(1500); await w.advance(3000); // backoff doubles up to its ceiling
  w.net.up = true;
  await w.advance(8000);
  const view = w.server.review(s.lockdownId!);
  const stored = w.store.snapshot().events.filter(e => e.lockdownId === s.lockdownId);
  expect(new Set(view.received.map(r => r.eventId)).size).toBe(view.received.length);
  expect(view.received.map(r => r.eventId)).toEqual(stored.map(e => e.eventId));
  expect(view.received.some(r => r.type === "upload.failed")).toBe(true);
  expect(view.received.some(r => r.type === "upload.recovered")).toBe(true);
  expect(w.uploader.status().state).toBe("up-to-date");
});

it("does not multiply received events when acknowledgements are lost and batches are replayed", async () => {
  const w = world(), b = await bridge(w);
  w.net.loseAck = 2;
  const s = await admit(b, w);
  await settle();
  expect(w.uploader.status().state).toBe("retrying");
  await w.advance(1000); await w.advance(2000); await w.advance(4000);
  const view = w.server.review(s.lockdownId!);
  const stored = w.store.snapshot().events.filter(e => e.lockdownId === s.lockdownId);
  expect(view.received.map(r => r.eventId)).toEqual(stored.map(e => e.eventId));
  expect(w.uploader.status().state).toBe("up-to-date");
  // A client that restarted and forgot its progress replays everything; the service still holds each event once.
  w.d.files.delete("ack.json");
  const again = createAuditUploader({ store: createAuditStore(w.d.value, { now: () => w.c.wall, monotonicNow: () => w.c.mono }), client: w.server.client, credential: () => "good" });
  again.notify(); await settle();
  expect(w.server.review(s.lockdownId!).received).toHaveLength(stored.length);
});

it("survives a restart without resending acknowledged evidence", async () => {
  const w = world(), b = await bridge(w);
  const s = await admit(b, w);
  await settle();
  const before = w.server.deliveries;
  const restarted = createAuditStore(w.d.value, { now: () => w.c.wall, monotonicNow: () => w.c.mono });
  expect(restarted.pending(50).events).toEqual([]);
  expect(restarted.uploadState().acknowledged).toBeGreaterThan(0);
  expect(w.server.deliveries).toBe(before);
  expect(w.server.review(s.lockdownId!).received.length).toBeGreaterThan(0);
});

it("rejects batches for another lockdown or another attempt without recording them", async () => {
  const w = world(), b = await bridge(w);
  w.grant.lockdownId = "some-other-lockdown";
  await b.enter();
  const s = await b.state();
  w.store.append({ type: "probe", source: "main", lockdownId: s.lockdownId, sessionId: "session-1", attemptId: "attempt-1" });
  w.uploader.notify(); await settle();
  expect(w.server.review(s.lockdownId!).received).toEqual([]);
  expect(w.server.review("some-other-lockdown").received).toEqual([]);
  expect(w.uploader.status().undeliverableEvents).toBeGreaterThan(0);
  expect(w.uploader.status().state).toBe("up-to-date"); // refused for good: no endless retry
  expect(w.retries()).toBe(0);
  // Same lockdown but the credential is bound to a different attempt.
  const before = w.uploader.status().undeliverableEvents;
  w.grant.lockdownId = s.lockdownId!; w.grant.sessionId = "session-1"; w.grant.attemptId = "attempt-OTHER";
  w.store.append({ type: "probe-2", source: "main", lockdownId: s.lockdownId, sessionId: "session-1", attemptId: "attempt-1" });
  w.uploader.notify(); await settle();
  expect(w.server.review(s.lockdownId!).received).toEqual([]);
  expect(w.uploader.status().undeliverableEvents).toBeGreaterThan(before);
});

it("retries when the credential is missing and does not claim delivery", async () => {
  const w = world({ credential: undefined }), b = await bridge(w);
  const s = await admit(b, w);
  await settle();
  expect(w.uploader.status().state).toBe("retrying");
  expect(w.server.review(s.lockdownId!).received).toEqual([]);
  w.setCredential("good");
  await w.advance(1000);
  expect(w.uploader.status().state).toBe("up-to-date");
  expect(w.server.review(s.lockdownId!).received.length).toBeGreaterThan(0);
});

it("ignores acknowledgements that do not match what was sent", async () => {
  const c = { wall: Date.UTC(2026, 10, 12), mono: 0 };
  const store = createAuditStore(disk().value, { now: () => c.wall, monotonicNow: () => c.mono });
  const uploader = createAuditUploader({
    store, credential: () => "good", random: () => 0.5, schedule: () => () => {},
    client: { submit: async (_c, batch) => ({ ok: true, ack: { batchId: "someone-else", lockdownId: batch.lockdownId, receivedAt: 1, accepted: batch.events.map(e => e.eventId), duplicates: [], rejected: [] } }) },
  });
  store.append({ type: "a", source: "main", lockdownId: "L1", sessionId: null, attemptId: null });
  uploader.notify(); await settle();
  expect(uploader.status()).toMatchObject({ state: "retrying", acknowledgedEvents: 0 });
  expect(store.pending(10).events.length).toBeGreaterThan(0);
});

it("distinguishes unacknowledged, acknowledged and evicted-before-upload evidence under a capped queue", async () => {
  const w = world({ capBytes: 12_000, reserveBytes: 3000, segmentBytes: 700 });
  w.net.up = false;
  w.grant.lockdownId = "L1"; w.grant.sessionId = "session-1"; w.grant.attemptId = "attempt-1";
  const stamp = { lockdownId: "L1", sessionId: "session-1", attemptId: "attempt-1" };
  w.store.append({ type: "first", source: "main", ...stamp });
  for (let i = 0; i < 120; i++) { w.store.append({ type: "bulk", source: "native", metadata: { filler: "x".repeat(60) }, ...stamp }); w.c.mono++; w.c.wall++; }
  w.uploader.notify(); await settle();
  const offline = w.uploader.status();
  expect(offline.state).toBe("retrying");
  expect(offline.acknowledgedEvents).toBe(0);
  expect(offline.lostBeforeUpload).toBeGreaterThan(0);
  expect(offline.unacknowledgedEvents).toBeGreaterThan(0);
  const held = w.store.snapshot().events.length;
  expect(offline.unacknowledgedEvents).toBe(held);
  w.net.up = true;
  await w.advance(8000); await w.advance(8000);
  const done = w.uploader.status();
  expect(done).toMatchObject({ state: "up-to-date", unacknowledgedEvents: 0 });
  expect(done.acknowledgedEvents).toBeGreaterThan(0);
  const view = w.server.review("L1");
  expect(view.reportedGaps.length).toBeGreaterThan(0);
  expect(view.unexplained).toEqual([]);
  expect(view.received[0].sequence).toBeGreaterThan(0); // the oldest evidence was evicted, and the service was told
});

it("never delays emergency release or answering for a stuck upload", async () => {
  const w = world();
  const stuck = createAuditUploader({ store: w.store, client: { submit: () => new Promise<unknown>(() => {}) }, credential: () => "good" });
  const b = await createBridge(handlers, { audit: w.store, upload: stuck });
  const s = await admit(b, w);
  expect(b.lockdown.state()).toMatchObject({ phase: "Active", canAnswer: true });
  await exit(b, s.lockdownId);
  expect(b.lockdown.state()).toMatchObject({ phase: "Released", reason: "emergency-exit" });
  expect(b.restricted()).toBe(false);
});

it("keeps escape available and reports degraded storage when audit storage and the network both fail", async () => {
  const w = world();
  w.d.fault.append = true; w.d.fault.write = true; w.net.up = false;
  const b = await bridge(w);
  const s = await admit(b, w);
  expect(b.lockdown.state().securityLogging).toMatchObject({ status: "degraded" });
  await exit(b, s.lockdownId);
  expect(b.lockdown.state().phase).toBe("Released");
});

it("exposes only counts to the renderer, never audit contents", async () => {
  const w = world(), b = await bridge(w);
  await admit(b, w); await settle();
  const upload = b.lockdown.state().securityLogging!.upload!;
  expect(Object.keys(upload).sort()).toEqual(["acknowledgedEvents", "lostBeforeUpload", "state", "unacknowledgedEvents", "undeliverableEvents"]);
});

it("recovers when a submission hangs forever instead of wedging delivery", async () => {
  const w = world();
  let hang = true;
  const uploader = createAuditUploader({
    store: w.store, credential: () => "good", random: () => 0.5, baseDelayMs: 1000, timeoutMs: 5000,
    schedule: (fn, ms) => { const t = { at: w.c.mono + ms, fn, live: true }; timersOf.push(t); return () => { t.live = false; }; },
    client: { submit: (cred, batch) => hang ? new Promise<unknown>(() => {}) : w.server.client.submit(cred, batch) },
  });
  const timersOf: { at: number; fn: () => void; live: boolean }[] = [];
  const tick = async (ms: number) => { w.c.mono += ms; w.c.wall += ms; for (const t of timersOf.filter(t => t.live && t.at <= w.c.mono)) { t.live = false; t.fn(); } await settle(); };
  w.grant.lockdownId = "L1";
  w.store.append({ type: "a", source: "main", lockdownId: "L1", sessionId: null, attemptId: null });
  uploader.notify(); await settle();
  expect(uploader.status().state).toBe("pending");
  await tick(5000);
  expect(uploader.status().state).toBe("retrying");
  hang = false;
  await tick(2000);
  expect(uploader.status().state).toBe("up-to-date");
  expect(w.server.review("L1").received.map(r => r.type)).toContain("a");
});
