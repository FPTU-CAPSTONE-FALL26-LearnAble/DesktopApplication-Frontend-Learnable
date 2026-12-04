import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { MonitoringHeartbeat } from "@shared/domain/monitoring";
import { ApiFailure } from "@/api/client";
import { createHeartbeatStorage, HEARTBEAT_INTERVAL_MS, openMonitoringHeartbeat, type HeartbeatPorts, type HeartbeatRecord } from "./heartbeat";

const ATTEMPT = "00000000-0000-4000-8000-0000000000a1";

function memoryStorage() {
  const map = new Map<string, string>();
  return { map, getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => { map.set(k, v); }, removeItem: (k: string) => { map.delete(k); } };
}

let ids = 0;
function harness(local = memoryStorage()) {
  const sent: MonitoringHeartbeat[] = [];
  let serverSequence = 0;
  const post = vi.fn(async (_attemptId: string, heartbeat: MonitoringHeartbeat) => {
    sent.push(heartbeat);
    serverSequence = Math.max(serverSequence, heartbeat.sequenceNumber);
    return { serverTime: "2026-12-04T09:00:00Z", lastSeenAt: "2026-12-04T09:00:00Z", sequenceNumber: serverSequence };
  });
  const ports: HeartbeatPorts & { post: typeof post } = {
    post, storage: createHeartbeatStorage("candidate", ATTEMPT, local), camera: () => "Unknown", random: () => 0,
    uuid: () => `00000000-0000-4000-8000-${String(++ids).padStart(12, "0")}`,
  };
  const stored = () => { const raw = [...local.map.values()][0]; return raw ? JSON.parse(raw) as HeartbeatRecord : null; };
  return { ports, sent, local, stored, setServerSequence: (n: number) => { serverSequence = n; } };
}

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

it("beats at once, then every interval, counting up from 1 with Unknown camera", async () => {
  const h = harness();
  const sender = openMonitoringHeartbeat(ATTEMPT, "candidate", h.ports);
  await vi.advanceTimersByTimeAsync(0);
  expect(h.sent).toHaveLength(1);
  await vi.advanceTimersByTimeAsync(HEARTBEAT_INTERVAL_MS);
  await vi.advanceTimersByTimeAsync(HEARTBEAT_INTERVAL_MS);
  expect(h.sent.map(b => b.sequenceNumber)).toEqual([1, 2, 3]);
  expect(new Set(h.sent.map(b => b.clientSessionId)).size).toBe(1);
  expect(h.sent.every(b => b.cameraStatus === "Unknown")).toBe(true);
  sender.stop();
});

it("reuses the stored session and keeps counting after a restart", async () => {
  const local = memoryStorage();
  const first = harness(local);
  const a = openMonitoringHeartbeat(ATTEMPT, "candidate", first.ports);
  await vi.advanceTimersByTimeAsync(HEARTBEAT_INTERVAL_MS);
  a.stop();
  const second = harness(local);
  const b = openMonitoringHeartbeat(ATTEMPT, "candidate", second.ports);
  await vi.advanceTimersByTimeAsync(0);
  expect(second.sent[0]).toMatchObject({ clientSessionId: first.sent[0]!.clientSessionId, sequenceNumber: 3 });
  b.stop();
});

it("catches up at once when the exam service already holds a higher sequence number", async () => {
  const h = harness();
  h.setServerSequence(40);
  const sender = openMonitoringHeartbeat(ATTEMPT, "candidate", h.ports);
  await vi.advanceTimersByTimeAsync(0);
  expect(h.sent.map(b => b.sequenceNumber)).toEqual([1, 41]);
  expect(h.stored()?.lastSequence).toBe(41);
  sender.stop();
});

it("keeps beating through outages and server faults", async () => {
  const h = harness();
  h.ports.post.mockRejectedValueOnce(new ApiFailure({ kind: "network" }));
  h.ports.post.mockRejectedValueOnce(new ApiFailure({ kind: "server", status: 503 }));
  const sender = openMonitoringHeartbeat(ATTEMPT, "candidate", h.ports);
  await vi.advanceTimersByTimeAsync(HEARTBEAT_INTERVAL_MS * 2);
  expect(sender.status()).toBe("running");
  expect(h.ports.post).toHaveBeenCalledTimes(3);
  expect(h.sent.map(b => b.sequenceNumber)).toEqual([3]);
  sender.stop();
});

it("stops quietly when the exam service refuses this device or the attempt is over", async () => {
  const h = harness();
  h.ports.post.mockRejectedValueOnce(new ApiFailure({ kind: "conflict", status: 409, code: "MONITORING_SESSION_CHANGED" }));
  const sender = openMonitoringHeartbeat(ATTEMPT, "candidate", h.ports);
  await vi.advanceTimersByTimeAsync(HEARTBEAT_INTERVAL_MS * 3);
  expect(sender.status()).toBe("refused");
  expect(h.ports.post).toHaveBeenCalledTimes(1);
  await sender.beat();
  expect(h.ports.post).toHaveBeenCalledTimes(1);
});

it("beats on demand without doubling a beat in flight, and sends nothing after stop", async () => {
  const h = harness();
  const sender = openMonitoringHeartbeat(ATTEMPT, "candidate", h.ports);
  void sender.beat();
  await vi.advanceTimersByTimeAsync(0);
  expect(h.ports.post).toHaveBeenCalledTimes(1);
  await sender.beat();
  expect(h.ports.post).toHaveBeenCalledTimes(2);
  sender.stop();
  await vi.advanceTimersByTimeAsync(HEARTBEAT_INTERVAL_MS * 3);
  expect(h.ports.post).toHaveBeenCalledTimes(2);
  expect(sender.status()).toBe("stopped");
});

it("starts a new session when the stored record is unreadable", async () => {
  const local = memoryStorage();
  local.setItem(`learnable.exam.monitoring.v1:${JSON.stringify(["candidate", ATTEMPT])}`, "{not json");
  const h = harness(local);
  const sender = openMonitoringHeartbeat(ATTEMPT, "candidate", h.ports);
  await vi.advanceTimersByTimeAsync(0);
  expect(h.sent[0]?.sequenceNumber).toBe(1);
  expect(h.stored()?.clientSessionId).toBe(h.sent[0]?.clientSessionId);
  sender.stop();
});
