import { z } from "zod";
import type { MonitoringCameraStatus, MonitoringHeartbeat, MonitoringHeartbeatResult } from "@shared/domain/monitoring";
import { classifyMonitoringFailure, postMonitoringHeartbeat } from "@/api/monitoring";

/** Live Monitoring shows Stale after 45 s and Offline after 90 s without a heartbeat; this stays well inside both. */
export const HEARTBEAT_INTERVAL_MS = 15_000;
/** Spread over this much more so a room of students does not beat in step. */
export const HEARTBEAT_JITTER_MS = 5_000;

const recordSchema = z.object({
  version: z.literal(1), candidateId: z.string().min(1), attemptId: z.string().min(1),
  /** Fixed for the attempt on this device: the exam service refuses any other once it has seen one. */
  clientSessionId: z.string().uuid(),
  /** The highest sequence number sent or confirmed; the next heartbeat goes above it. */
  lastSequence: z.number().int().nonnegative(),
}).strict();
export type HeartbeatRecord = z.infer<typeof recordSchema>;

export interface HeartbeatStorage {
  read(): HeartbeatRecord | null;
  write(record: HeartbeatRecord): void;
}

/** Per candidate and attempt, kept across launches so a restart reuses the session and keeps counting up. */
export function createHeartbeatStorage(candidateId: string, attemptId: string,
  storage: Pick<Storage, "getItem" | "setItem" | "removeItem"> = window.localStorage): HeartbeatStorage {
  const key = `learnable.exam.monitoring.v1:${JSON.stringify([candidateId, attemptId])}`;
  return {
    read() {
      const raw = storage.getItem(key);
      if (raw === null) return null;
      try {
        const record = recordSchema.parse(JSON.parse(raw));
        if (record.candidateId === candidateId && record.attemptId === attemptId) return record;
      } catch { /* Unreadable: fall through. */ }
      storage.removeItem(key);
      return null;
    },
    write(record) { storage.setItem(key, JSON.stringify(record)); },
  };
}

/** The exam service and the device, as the heartbeat uses them; a test hands in fakes. */
export interface HeartbeatPorts {
  post(attemptId: string, heartbeat: MonitoringHeartbeat, signal?: AbortSignal): Promise<MonitoringHeartbeatResult>;
  storage: HeartbeatStorage;
  /** The proctoring camera as this device knows it: Unknown when this attempt is not recorded. */
  camera(): MonitoringCameraStatus;
  random(): number;
  uuid(): string;
}

/** `camera`: the proctoring camera of this attempt, as the session knows it (Unknown when it is not recorded). */
export function realHeartbeatPorts(candidateId: string, attemptId: string,
  camera: () => MonitoringCameraStatus = () => "Unknown"): HeartbeatPorts {
  return {
    post: postMonitoringHeartbeat, storage: createHeartbeatStorage(candidateId, attemptId),
    camera, random: Math.random, uuid: () => crypto.randomUUID(),
  };
}

export type HeartbeatStatus = "running" | "stopped" | "refused";
export interface MonitoringHeartbeatSender {
  /** Sends a heartbeat now (after a reconnect, say) unless one is already on its way. Never rejects. */
  beat(): Promise<void>;
  /** Stops for good: the attempt is over on this device, or the screen is gone. */
  stop(): void;
  /** `refused`: the exam service takes no heartbeats from this device for the attempt. */
  status(): HeartbeatStatus;
}

/**
 * Tells Live Monitoring this attempt is still connected: one heartbeat at once, then one every 15–20 s until stopped.
 * A failed beat waits for the next one; a refusal (attempt over, another session) stops quietly. Nothing here reaches
 * the student or holds up answering.
 */
export function openMonitoringHeartbeat(attemptId: string, candidateId: string,
  ports: HeartbeatPorts = realHeartbeatPorts(candidateId, attemptId)): MonitoringHeartbeatSender {
  let status: HeartbeatStatus = "running";
  let record: HeartbeatRecord;
  try { record = ports.storage.read() ?? fresh(); } catch { record = fresh(); }
  save();
  const abort = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let inFlight: Promise<void> | null = null;

  function fresh(): HeartbeatRecord {
    return { version: 1, candidateId, attemptId, clientSessionId: ports.uuid(), lastSequence: 0 };
  }
  function save() { try { ports.storage.write(record); } catch { /* Kept in memory only. */ } }

  function schedule() {
    clearTimeout(timer);
    if (status !== "running") return;
    timer = setTimeout(() => { void beat(); }, HEARTBEAT_INTERVAL_MS + Math.floor(ports.random() * HEARTBEAT_JITTER_MS));
  }

  async function send(catchingUp = false): Promise<void> {
    // Counted and stored before sending, so a crash mid-request can never make the next launch repeat a number.
    const sequenceNumber = record.lastSequence + 1;
    record = { ...record, lastSequence: sequenceNumber };
    save();
    try {
      const result = await ports.post(attemptId, { clientSessionId: record.clientSessionId, sequenceNumber, cameraStatus: ports.camera() },
        abort.signal);
      if (status !== "running") return;
      if (result.sequenceNumber > record.lastSequence && !catchingUp) {
        // The exam service already holds a higher number (local storage was behind), so this beat changed nothing.
        // Catch up and send again at once, so Last seen moves now rather than in 20 s.
        record = { ...record, lastSequence: result.sequenceNumber };
        save();
        await send(true);
      }
    } catch (error) {
      if (status !== "running") return;
      if (classifyMonitoringFailure(error) === "stop") { status = "refused"; clearTimeout(timer); }
    }
  }

  function beat(): Promise<void> {
    if (status !== "running") return Promise.resolve();
    if (inFlight) return inFlight;
    clearTimeout(timer);
    inFlight = send().finally(() => { inFlight = null; schedule(); });
    return inFlight;
  }

  void beat();
  return {
    beat,
    stop() {
      if (status === "running") status = "stopped";
      clearTimeout(timer);
      abort.abort();
    },
    status: () => status,
  };
}
