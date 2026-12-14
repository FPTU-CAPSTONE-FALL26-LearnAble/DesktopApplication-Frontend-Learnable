import { afterEach, expect, it, vi } from "vitest";
import { acceptActivityConsent, classifyActivityFailure, createActivitySession, getActivityPolicy, postActivityBatch } from "./activity";
import { ApiFailure } from "./client";

const SCHEDULE = "00000000-0000-4000-8000-000000000001";
const policy = { enabled: true, policyVersion: "activity-policy-v1", retentionDays: 30, consentAccepted: false, uploadGraceSeconds: 600,
  maxBatchSize: 100, maxMetadataBytes: 2048, flushIntervalSeconds: 5, flushJitterSeconds: 5, eventTypes: ["QUESTION_OPENED"] };
const envelope = (data: unknown, status = 200) => new Response(JSON.stringify({ success: status < 400, message: "m", data, errors: null }), { status });
const failure = (status: number, errors: string[] | null) => new Response(JSON.stringify({ success: false, message: "no", data: null, errors }), { status });
afterEach(() => { vi.unstubAllGlobals(); });

it("reads the schedule's activity policy", async () => {
  const fetcher = vi.fn(async () => envelope(policy));
  vi.stubGlobal("fetch", fetcher);
  await expect(getActivityPolicy(SCHEDULE)).resolves.toEqual(policy);
  expect(String((fetcher.mock.calls[0] as unknown[])[0])).toMatch(new RegExp(`/me/exam-schedules/${SCHEDULE}/activity-policy$`));
});

it("treats a missing route as an exam service without activity logging", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 404 })));
  await expect(getActivityPolicy(SCHEDULE)).resolves.toMatchObject({ enabled: false });
});

it("keeps a missing enrollment a failure", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => failure(404, ["ACTIVITY_NOT_FOUND"])));
  await expect(getActivityPolicy(SCHEDULE)).rejects.toMatchObject({ detail: { kind: "not_found", code: "ACTIVITY_NOT_FOUND" } });
});

it("rejects an enabled policy without a version", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => envelope({ ...policy, policyVersion: "" })));
  await expect(getActivityPolicy(SCHEDULE)).rejects.toBeInstanceOf(ApiFailure);
});

it("accepts exactly the given version and nothing else", async () => {
  const fetcher = vi.fn(async (_url: string, _init?: RequestInit) => envelope({ scheduleId: SCHEDULE, consentAt: "2026-11-16T09:00:00Z", policyVersion: "activity-policy-v1" }));
  vi.stubGlobal("fetch", fetcher);
  await expect(acceptActivityConsent(SCHEDULE, "activity-policy-v1")).resolves.toMatchObject({ policyVersion: "activity-policy-v1" });
  const [url, init] = fetcher.mock.calls[0]!;
  expect(url).toMatch(/\/activity-consent$/);
  expect(init?.method).toBe("POST");
  expect(JSON.parse(String(init?.body))).toEqual({ accepted: true, policyVersion: "activity-policy-v1" });
});

it("carries the refusal code of a refused acceptance", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => failure(409, ["ACTIVITY_CONSENT_LOCKED"])));
  await expect(acceptActivityConsent(SCHEDULE, "activity-policy-v1")).rejects.toMatchObject({ detail: { kind: "conflict", code: "ACTIVITY_CONSENT_LOCKED" } });
});

const ATTEMPT = "00000000-0000-4000-8000-0000000000a1";
const SESSION = "00000000-0000-4000-8000-0000000000b1";
const CLIENT_SESSION = "00000000-0000-4000-8000-0000000000c1";
const session = { sessionId: SESSION, attemptId: ATTEMPT, clientSessionId: CLIENT_SESSION, schemaVersion: 1, serverTime: "2026-12-02T09:00:00Z",
  clientStartedAt: "2026-12-02T09:00:00Z", timelineAnchorAt: "2026-12-02T09:00:00Z", timeBasis: "ServerAnchored",
  expiresAt: "2027-01-01T00:00:00Z", uploadDeadlineAt: "2026-12-02T11:10:00Z" };

it("registers an activity session with schema version 1", async () => {
  const fetcher = vi.fn(async (_url: string, _init?: RequestInit) => envelope(session));
  vi.stubGlobal("fetch", fetcher);
  await expect(createActivitySession(ATTEMPT, { clientSessionId: CLIENT_SESSION, clientStartedAt: "2026-12-02T09:00:00Z" })).resolves.toEqual(session);
  const [url, init] = fetcher.mock.calls[0]!;
  expect(url).toMatch(new RegExp(`/exam-attempts/${ATTEMPT}/activity-sessions$`));
  expect(JSON.parse(String(init?.body))).toEqual({ clientSessionId: CLIENT_SESSION, clientStartedAt: "2026-12-02T09:00:00Z", schemaVersion: 1 });
});

it("uploads a batch and reads accepted and duplicate ids", async () => {
  const event = { clientEventId: "00000000-0000-4000-8000-0000000000d1", sequenceNumber: 1, eventType: "APP_SESSION_STARTED" as const,
    occurredAt: "2026-12-02T09:00:00Z", clientElapsedMs: 0, metadata: {} };
  const fetcher = vi.fn(async (_url: string, _init?: RequestInit) => envelope({ acceptedEventIds: [event.clientEventId], duplicateEventIds: null, serverTime: "2026-12-02T09:00:01Z" }));
  vi.stubGlobal("fetch", fetcher);
  await expect(postActivityBatch(ATTEMPT, SESSION, [event])).resolves.toEqual({ acceptedEventIds: [event.clientEventId], duplicateEventIds: [], serverTime: "2026-12-02T09:00:01Z" });
  const [url, init] = fetcher.mock.calls[0]!;
  expect(url).toMatch(/\/activities\/batch$/);
  expect(JSON.parse(String(init?.body))).toEqual({ sessionId: SESSION, events: [event] });
});

it.each([
  [new ApiFailure({ kind: "network" }), "retry"],
  [new ApiFailure({ kind: "server", status: 503 }), "retry"],
  [new ApiFailure({ kind: "server", status: 429 }), "retry"],
  [new ApiFailure({ kind: "validation", status: 400, code: "INVALID_ACTIVITY_METADATA" }), "invalid"],
  [new ApiFailure({ kind: "conflict", status: 409, code: "ACTIVITY_EVENT_CONFLICT" }), "invalid"],
  [new ApiFailure({ kind: "conflict", status: 409, code: "ACTIVITY_UPLOAD_WINDOW_CLOSED" }), "stop"],
  [new ApiFailure({ kind: "server", status: 410, code: "ACTIVITY_EXPIRED" }), "stop"],
  [new ApiFailure({ kind: "not_found", status: 404, code: "ACTIVITY_NOT_FOUND" }), "stop"],
] as const)("classifies %o as %s", (error, expected) => {
  expect(classifyActivityFailure(error)).toBe(expected);
});
