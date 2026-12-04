import type { ActivityBatchResult, ActivityEvent, ActivityEventMap, ActivityPolicy, ActivitySession, ActivitySignal }
  from "@shared/domain/activity";
import { ACTIVITY_MAX_BATCH, ACTIVITY_MAX_ELAPSED_MS } from "@shared/contracts/activity";
import { classifyActivityFailure, createActivitySession, getActivityPolicy, postActivityBatch } from "@/api/activity";
import { createActivityOutbox, trimOutbox, type ActivityOutboxRecord, type ActivityOutboxStorage, type OutboxSession } from "./outbox";

/** The exam service and the device, as the recorder uses them; a test hands in fakes. */
export interface ActivityRecorderPorts {
  policy(scheduleId: string, signal?: AbortSignal): Promise<ActivityPolicy>;
  createSession(attemptId: string, session: { clientSessionId: string; clientStartedAt: string }, signal?: AbortSignal): Promise<ActivitySession>;
  postBatch(attemptId: string, sessionId: string, events: ActivityEvent[], signal?: AbortSignal): Promise<ActivityBatchResult>;
  storage: ActivityOutboxStorage;
  now(): number;
  monotonicNow(): number;
  random(): number;
  uuid(): string;
}

export type ActivityRecorderStatus = "starting" | "recording" | "ended" | "off" | "closed";
export interface ActivityRecorder {
  /** Notes one observation. Never throws and never waits: logging cannot hold up answering. */
  record(signal: ActivitySignal): void;
  /** The attempt is over for this device: notes why, then keeps uploading what is left until the upload window closes. */
  end(reason: NonNullable<ActivityEventMap["APP_SESSION_ENDED"]["reasonCode"]>): void;
  /** Uploads what is pending now. Resolves when this round is done, whatever its outcome. */
  flush(): Promise<void>;
  /** Stops timers. Pending events stay stored for the next launch. */
  close(): void;
  status(): ActivityRecorderStatus;
}

/** Answer edits arrive per keystroke in essays and code; one per question in this window is enough to show the activity. */
export const ANSWER_CHANGE_INTERVAL_MS = 3000;
const DEFAULT_FLUSH_SECONDS = 5;

export function realActivityPorts(candidateId: string, attemptId: string): ActivityRecorderPorts {
  return {
    policy: getActivityPolicy, createSession: createActivitySession, postBatch: postActivityBatch,
    storage: createActivityOutbox(candidateId, attemptId),
    now: () => Date.now(), monotonicNow: () => performance.now(), random: Math.random, uuid: () => crypto.randomUUID(),
  };
}

/**
 * Activity logging for one attempt on this device (backend `ExamActivitiesController`). Runs only when the schedule's
 * policy is on and this student accepted it. Each launch is its own session; events are numbered within it, timed from
 * its start on the monotonic clock, frozen when stored, and uploaded in batches. Sending a stored event again is always
 * safe: the exam service reports it as a duplicate. No failure here reaches the student.
 */
export function openActivityRecorder(attempt: { attemptId: string; examScheduleId: string }, candidateId: string,
  ports: ActivityRecorderPorts = realActivityPorts(candidateId, attempt.attemptId)): ActivityRecorder {
  let status: ActivityRecorderStatus = "starting";
  let policy: ActivityPolicy | null = null;
  let record: ActivityOutboxRecord = { version: 1, candidateId, attemptId: attempt.attemptId, uploadDeadlineAt: null, sessions: [] };
  let current: OutboxSession | null = null;
  const startedMono = ports.monotonicNow();
  const startedAt = new Date(ports.now()).toISOString();
  /** Observations made before the policy was read; timed when they happened. */
  const early: { signal: ActivitySignal; at: number; mono: number }[] = [];
  let endReason: Parameters<ActivityRecorder["end"]>[0] | null = null;
  const lastAnswerChange = new Map<string, number>();
  const abort = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let flushing: Promise<void> | null = null;

  const save = () => { try { trimOutbox(record); ports.storage.write(record); } catch { /* Kept in memory only. */ } };
  const drop = () => { try { ports.storage.remove(); } catch { /* Nothing more to do. */ } };
  const off = (forget: boolean) => {
    status = "off";
    clearTimeout(timer);
    early.length = 0;
    if (forget) drop();
  };
  const allowedType = (type: string) => !policy?.eventTypes.length || policy.eventTypes.includes(type);

  function append(signal: ActivitySignal, at: number, mono: number) {
    if (!current || !allowedType(signal.type)) return;
    const metadata = Object.fromEntries(Object.entries(signal.metadata).filter(([, value]) => typeof value === "string")) as Record<string, string>;
    current.pending.push({
      clientEventId: ports.uuid(), sequenceNumber: current.nextSequence++, eventType: signal.type,
      occurredAt: new Date(at).toISOString(),
      clientElapsedMs: Math.min(ACTIVITY_MAX_ELAPSED_MS, Math.max(0, Math.round(mono - startedMono))),
      metadata,
    });
  }

  function accept(signal: ActivitySignal): boolean {
    if (signal.type !== "ANSWER_CHANGED") return true;
    const mono = ports.monotonicNow();
    const last = lastAnswerChange.get(signal.metadata.attemptQuestionId);
    if (last !== undefined && mono - last < ANSWER_CHANGE_INTERVAL_MS) return false;
    lastAnswerChange.set(signal.metadata.attemptQuestionId, mono);
    return true;
  }

  function schedule(delayMs?: number) {
    clearTimeout(timer);
    if (status !== "recording" && status !== "ended") return;
    const base = (policy?.flushIntervalSeconds || DEFAULT_FLUSH_SECONDS) * 1000;
    const jitter = (policy?.flushJitterSeconds ?? 0) * 1000 * ports.random();
    timer = setTimeout(() => { void flush().finally(() => schedule()); }, delayMs ?? base + jitter);
  }

  /** `ok`: every event was stored or definitively refused. `retry` / `stop` as classified. */
  async function send(session: OutboxSession & { sessionId: string }, events: ActivityEvent[]): Promise<"ok" | "retry" | "stop"> {
    try {
      await ports.postBatch(attempt.attemptId, session.sessionId, events, abort.signal);
    } catch (error) {
      const failure = classifyActivityFailure(error);
      if (failure !== "invalid") return failure;
      // A refused batch is all-or-nothing; halve it until the refused event is alone, then leave that one out.
      if (events.length > 1) {
        const half = Math.ceil(events.length / 2);
        const first = await send(session, events.slice(0, half));
        return first === "ok" ? send(session, events.slice(half)) : first;
      }
    }
    const sent = new Set(events.map(event => event.clientEventId));
    session.pending = session.pending.filter(event => !sent.has(event.clientEventId));
    save();
    return "ok";
  }

  async function upload(): Promise<void> {
    if (record.uploadDeadlineAt && ports.now() >= Date.parse(record.uploadDeadlineAt)) { off(true); return; }
    const batchSize = Math.max(1, Math.min(ACTIVITY_MAX_BATCH, policy?.maxBatchSize || ACTIVITY_MAX_BATCH));
    for (const session of [...record.sessions]) {
      if (!session.pending.length) continue;
      if (!session.sessionId) {
        try {
          const registered = await ports.createSession(attempt.attemptId,
            { clientSessionId: session.clientSessionId, clientStartedAt: session.clientStartedAt }, abort.signal);
          session.sessionId = registered.sessionId;
          record.uploadDeadlineAt = registered.uploadDeadlineAt;
          save();
        } catch (error) {
          const failure = classifyActivityFailure(error);
          if (failure === "retry") return;
          if (failure === "stop") { off(true); return; }
          // This session cannot be registered as stored (e.g. registered before with other data): its events are lost.
          session.pending = [];
          save();
          continue;
        }
      }
      while (session.pending.length) {
        const outcome = await send(session as OutboxSession & { sessionId: string }, session.pending.slice(0, batchSize));
        if (outcome === "retry") return;
        if (outcome === "stop") { off(true); return; }
      }
    }
    // Earlier launches' sessions are done once empty; this launch's stays to number its next events.
    record.sessions = record.sessions.filter(session => session === current || session.pending.length);
    save();
    if (status === "ended" && record.sessions.every(session => !session.pending.length)) { clearTimeout(timer); status = "off"; drop(); }
  }

  function flush(): Promise<void> {
    if (status !== "recording" && status !== "ended") return Promise.resolve();
    flushing ??= upload().catch(() => { /* Logging never fails the exam. */ }).finally(() => { flushing = null; });
    return flushing;
  }

  function end(reason: Parameters<ActivityRecorder["end"]>[0]) {
    if (status === "starting") { endReason ??= reason; return; }
    if (status !== "recording") return;
    append({ type: "APP_SESSION_ENDED", metadata: { reasonCode: reason } }, ports.now(), ports.monotonicNow());
    status = "ended";
    save();
    schedule(0);
  }

  void (async () => {
    try {
      policy = await ports.policy(attempt.examScheduleId, abort.signal);
    } catch {
      // Without the policy nothing may be sent; the attempt itself is unaffected.
      if (status === "starting") off(false);
      return;
    }
    if (status !== "starting") return;
    if (!policy.enabled || !policy.consentAccepted) { off(false); return; }
    let stored: ActivityOutboxRecord | null = null;
    try { stored = ports.storage.read(); } catch { /* Start empty. */ }
    if (stored) record = stored;
    const recovered = record.sessions.length > 0;
    current = { clientSessionId: ports.uuid(), clientStartedAt: startedAt, sessionId: null, nextSequence: 1, pending: [] };
    record.sessions.push(current);
    status = "recording";
    append(recovered ? { type: "APP_SESSION_RECOVERED", metadata: { reasonCode: "AppRestart" } } : { type: "APP_SESSION_STARTED", metadata: {} },
      ports.now(), startedMono);
    for (const item of early.splice(0)) append(item.signal, item.at, item.mono);
    save();
    if (endReason) end(endReason);
    else schedule(0);
  })();

  return {
    record(signal) {
      if (status !== "starting" && status !== "recording") return;
      if (!accept(signal)) return;
      if (status === "starting") { early.push({ signal, at: ports.now(), mono: ports.monotonicNow() }); return; }
      append(signal, ports.now(), ports.monotonicNow());
      save();
    },
    end,
    flush,
    close() {
      clearTimeout(timer);
      abort.abort();
      status = "closed";
    },
    status: () => status,
  };
}
