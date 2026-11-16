import { afterEach, expect, it, vi } from "vitest";
import { acceptActivityConsent, getActivityPolicy } from "./activity";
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
