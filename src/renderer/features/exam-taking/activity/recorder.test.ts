import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { ActivityEvent, ActivityPolicy } from "@shared/domain/activity";
import { ApiFailure } from "@/api/client";
import { createActivityOutbox, type ActivityOutboxRecord } from "./outbox";
import { ANSWER_CHANGE_INTERVAL_MS, openActivityRecorder, type ActivityRecorderPorts } from "./recorder";

const ATTEMPT = { attemptId: "00000000-0000-4000-8000-0000000000a1", examScheduleId: "00000000-0000-4000-8000-0000000000e1" };
const QUESTION = "00000000-0000-4000-8000-0000000000f1";
const policy: ActivityPolicy = { enabled: true, policyVersion: "v1", retentionDays: 30, consentAccepted: true, uploadGraceSeconds: 600,
  maxBatchSize: 100, maxMetadataBytes: 2048, flushIntervalSeconds: 5, flushJitterSeconds: 0, eventTypes: [] };

function memoryStorage() {
  const map = new Map<string, string>();
  return { map, getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => { map.set(k, v); }, removeItem: (k: string) => { map.delete(k); } };
}

let harnesses = 0;
function harness(options: { policy?: Partial<ActivityPolicy>; storage?: ReturnType<typeof memoryStorage> } = {}) {
  const clock = { wall: Date.parse("2026-12-02T09:00:00Z"), mono: 1000 };
  let ids = ++harnesses * 1000;
  const local = options.storage ?? memoryStorage();
  const sent: { sessionId: string; events: ActivityEvent[] }[] = [];
  const stored = new Set<string>();
  const ports: ActivityRecorderPorts & { batch: ReturnType<typeof vi.fn>; session: ReturnType<typeof vi.fn> } = {
    policy: vi.fn(async () => ({ ...policy, ...options.policy })),
    session: vi.fn(),
    batch: vi.fn(),
    createSession: async (attemptId, body) => ports.session(attemptId, body),
    postBatch: async (attemptId, sessionId, events) => ports.batch(attemptId, sessionId, events),
    storage: createActivityOutbox("candidate", ATTEMPT.attemptId, local),
    now: () => clock.wall, monotonicNow: () => clock.mono, random: () => 0,
    uuid: () => `00000000-0000-4000-8000-${String(++ids).padStart(12, "0")}`,
  };
  ports.session.mockImplementation(async (_attemptId: string, body: { clientSessionId: string; clientStartedAt: string }) => ({
    sessionId: `11111111-0000-4000-8000-${body.clientSessionId.slice(-12)}`, attemptId: ATTEMPT.attemptId, clientSessionId: body.clientSessionId,
    schemaVersion: 1, serverTime: "2026-12-02T09:00:00Z", clientStartedAt: body.clientStartedAt, timelineAnchorAt: null, timeBasis: "ServerAnchored",
    expiresAt: "2027-01-01T00:00:00Z", uploadDeadlineAt: "2026-12-02T11:00:00Z",
  }));
  ports.batch.mockImplementation(async (_attemptId: string, sessionId: string, events: ActivityEvent[]) => {
    sent.push({ sessionId, events });
    const duplicates = events.filter(e => stored.has(e.clientEventId)).map(e => e.clientEventId);
    events.forEach(e => stored.add(e.clientEventId));
    return { acceptedEventIds: events.map(e => e.clientEventId).filter(id => !duplicates.includes(id)), duplicateEventIds: duplicates, serverTime: "2026-12-02T09:00:01Z" };
  });
  const tick = (ms: number) => { clock.wall += ms; clock.mono += ms; };
  const outbox = () => { const raw = [...local.map.values()][0]; return raw ? JSON.parse(raw) as ActivityOutboxRecord : null; };
  return { ports, sent, tick, local, outbox, types: () => sent.flatMap(b => b.events.map(e => e.eventType)) };
}

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

it("starts a session, numbers events from 1 and times them from the session start", async () => {
  const h = harness();
  const recorder = openActivityRecorder(ATTEMPT, "candidate", h.ports);
  h.tick(250);
  recorder.record({ type: "QUESTION_OPENED", metadata: { attemptQuestionId: QUESTION } });
  await vi.runOnlyPendingTimersAsync();
  await recorder.flush();
  expect(h.ports.session).toHaveBeenCalledTimes(1);
  const events = h.sent.flatMap(b => b.events);
  expect(events.map(e => [e.eventType, e.sequenceNumber, e.clientElapsedMs])).toEqual([
    ["APP_SESSION_STARTED", 1, 0],
    ["QUESTION_OPENED", 2, 250],
  ]);
  expect(events[1]!.metadata).toEqual({ attemptQuestionId: QUESTION });
  expect(h.outbox()?.sessions[0]?.pending).toEqual([]);
  recorder.close();
});

it("records nothing when logging is off or consent is missing", async () => {
  for (const off of [{ enabled: false }, { consentAccepted: false }]) {
    const h = harness({ policy: off });
    const recorder = openActivityRecorder(ATTEMPT, "candidate", h.ports);
    recorder.record({ type: "SUBMIT_REQUESTED", metadata: {} });
    await vi.runAllTimersAsync();
    expect(recorder.status()).toBe("off");
    expect(h.ports.session).not.toHaveBeenCalled();
    expect(h.outbox()).toBeNull();
  }
});

it("keeps events through an outage and sends the same content again", async () => {
  const h = harness();
  h.ports.batch.mockRejectedValueOnce(new ApiFailure({ kind: "network" }));
  const recorder = openActivityRecorder(ATTEMPT, "candidate", h.ports);
  await vi.advanceTimersByTimeAsync(0);
  expect(h.outbox()?.sessions[0]?.pending).toHaveLength(1);
  const kept = h.outbox()!.sessions[0]!.pending[0];
  await vi.advanceTimersByTimeAsync(5000);
  expect(h.sent.at(-1)!.events[0]).toEqual(kept);
  expect(h.outbox()?.sessions[0]?.pending).toEqual([]);
  recorder.close();
});

it("a restart is a new session that says it recovered, and still uploads the earlier session's events", async () => {
  const storage = memoryStorage();
  const first = harness({ storage });
  first.ports.session.mockRejectedValue(new ApiFailure({ kind: "network" }));
  const before = openActivityRecorder(ATTEMPT, "candidate", first.ports);
  await vi.advanceTimersByTimeAsync(0);
  before.record({ type: "EXAM_WINDOW_FOCUS_LOST", metadata: {} });
  before.close();

  const second = harness({ storage });
  const after = openActivityRecorder(ATTEMPT, "candidate", second.ports);
  await vi.advanceTimersByTimeAsync(0);
  expect(second.ports.session).toHaveBeenCalledTimes(2);
  expect(second.sent.map(b => b.events.map(e => [e.eventType, e.sequenceNumber]))).toEqual([
    [["APP_SESSION_STARTED", 1], ["EXAM_WINDOW_FOCUS_LOST", 2]],
    [["APP_SESSION_RECOVERED", 1]],
  ]);
  expect(second.sent[1]!.events[0]!.metadata).toEqual({ reasonCode: "AppRestart" });
  expect(new Set(second.sent.map(b => b.sessionId)).size).toBe(2);
  after.close();
});

it("isolates and leaves out an event the exam service refuses", async () => {
  const h = harness();
  const recorder = openActivityRecorder(ATTEMPT, "candidate", h.ports);
  await vi.advanceTimersByTimeAsync(0);
  h.ports.batch.mockImplementation(async (_a: string, _s: string, events: ActivityEvent[]) => {
    if (events.some(e => e.eventType === "QUESTION_OPENED")) throw new ApiFailure({ kind: "validation", status: 400, code: "INVALID_ACTIVITY_QUESTION" });
    h.sent.push({ sessionId: _s, events });
    return { acceptedEventIds: events.map(e => e.clientEventId), duplicateEventIds: [], serverTime: "2026-12-02T09:00:01Z" };
  });
  recorder.record({ type: "EXAM_WINDOW_FOCUS_LOST", metadata: {} });
  recorder.record({ type: "QUESTION_OPENED", metadata: { attemptQuestionId: QUESTION } });
  recorder.record({ type: "EXAM_WINDOW_FOCUS_GAINED", metadata: {} });
  await recorder.flush();
  expect(h.types()).toEqual(["APP_SESSION_STARTED", "EXAM_WINDOW_FOCUS_LOST", "EXAM_WINDOW_FOCUS_GAINED"]);
  expect(h.outbox()?.sessions[0]?.pending).toEqual([]);
  recorder.close();
});

it("stops and forgets once the upload window has closed", async () => {
  const h = harness();
  h.ports.batch.mockRejectedValue(new ApiFailure({ kind: "conflict", status: 409, code: "ACTIVITY_UPLOAD_WINDOW_CLOSED" }));
  const recorder = openActivityRecorder(ATTEMPT, "candidate", h.ports);
  await vi.advanceTimersByTimeAsync(0);
  expect(recorder.status()).toBe("off");
  expect(h.outbox()).toBeNull();
  recorder.record({ type: "SUBMIT_REQUESTED", metadata: {} });
  await vi.advanceTimersByTimeAsync(10_000);
  expect(h.ports.batch).toHaveBeenCalledTimes(1);
});

it("notes one answer change per question in a short window", async () => {
  const h = harness();
  const recorder = openActivityRecorder(ATTEMPT, "candidate", h.ports);
  await vi.advanceTimersByTimeAsync(0);
  const change = { type: "ANSWER_CHANGED", metadata: { attemptQuestionId: QUESTION } } as const;
  recorder.record(change);
  h.tick(100);
  recorder.record(change);
  h.tick(ANSWER_CHANGE_INTERVAL_MS);
  recorder.record(change);
  await recorder.flush();
  expect(h.types().filter(t => t === "ANSWER_CHANGED")).toHaveLength(2);
  recorder.close();
});

it("ends with the reason, uploads the rest, then clears the outbox and ignores later events", async () => {
  const h = harness();
  const recorder = openActivityRecorder(ATTEMPT, "candidate", h.ports);
  recorder.record({ type: "SUBMIT_REQUESTED", metadata: {} });
  recorder.end("Submitted");
  await vi.advanceTimersByTimeAsync(0);
  expect(h.types()).toEqual(["APP_SESSION_STARTED", "SUBMIT_REQUESTED", "APP_SESSION_ENDED"]);
  expect(h.sent.at(-1)!.events.at(-1)!.metadata).toEqual({ reasonCode: "Submitted" });
  expect(recorder.status()).toBe("off");
  expect(h.outbox()).toBeNull();
  recorder.record({ type: "EXAM_WINDOW_FOCUS_LOST", metadata: {} });
  await vi.advanceTimersByTimeAsync(10_000);
  expect(h.ports.batch).toHaveBeenCalledTimes(1);
});

it("sends only event types the policy lists, when it lists any", async () => {
  const h = harness({ policy: { eventTypes: ["APP_SESSION_STARTED", "QUESTION_OPENED"] } });
  const recorder = openActivityRecorder(ATTEMPT, "candidate", h.ports);
  recorder.record({ type: "EXAM_WINDOW_FOCUS_LOST", metadata: {} });
  recorder.record({ type: "QUESTION_OPENED", metadata: { attemptQuestionId: QUESTION } });
  await vi.advanceTimersByTimeAsync(0);
  expect(h.types()).toEqual(["APP_SESSION_STARTED", "QUESTION_OPENED"]);
  recorder.close();
});

it("splits a long queue into batches no larger than the policy allows", async () => {
  const h = harness({ policy: { maxBatchSize: 2 } });
  const recorder = openActivityRecorder(ATTEMPT, "candidate", h.ports);
  for (let i = 0; i < 4; i++) recorder.record({ type: "EXAM_WINDOW_FOCUS_LOST", metadata: {} });
  await vi.advanceTimersByTimeAsync(0);
  expect(h.sent.map(b => b.events.length)).toEqual([2, 2, 1]);
  recorder.close();
});
