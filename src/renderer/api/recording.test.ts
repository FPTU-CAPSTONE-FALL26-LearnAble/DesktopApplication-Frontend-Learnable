import { afterEach, expect, it, vi } from "vitest";
import { acceptRecordingConsent, getRecordingPolicy } from "./recording";
import { ApiFailure } from "./client";

const SCHEDULE = "00000000-0000-4000-8000-000000000001";
const policy = { enabled: true, recordingRequired: true, cameraUnavailablePolicy: "AllowWithFlag", policyVersion: "recording-policy-v1",
  retentionDays: 30, consentAccepted: false, uploadGraceSeconds: 600, segmentDurationSeconds: 60, uploadJitterMaxSeconds: 10,
  maxSegmentSizeBytes: 52_428_800 };
const envelope = (data: unknown, status = 200) => new Response(JSON.stringify({ success: status < 400, message: "m", data, errors: null }), { status });
const failure = (status: number, errors: string[] | null) => new Response(JSON.stringify({ success: false, message: "no", data: null, errors }), { status });
afterEach(() => { vi.unstubAllGlobals(); });

it("reads the schedule's recording policy", async () => {
  const fetcher = vi.fn(async () => envelope(policy));
  vi.stubGlobal("fetch", fetcher);
  await expect(getRecordingPolicy(SCHEDULE)).resolves.toEqual(policy);
  expect(String((fetcher.mock.calls[0] as unknown[])[0])).toMatch(new RegExp(`/me/exam-schedules/${SCHEDULE}/recording-policy$`));
});

it("treats a missing route as an exam service without proctoring", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 404 })));
  await expect(getRecordingPolicy(SCHEDULE)).resolves.toMatchObject({ enabled: false, recordingRequired: false });
});

it("keeps a missing enrollment a failure", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => failure(404, ["RECORDING_NOT_FOUND"])));
  await expect(getRecordingPolicy(SCHEDULE)).rejects.toMatchObject({ detail: { kind: "not_found", code: "RECORDING_NOT_FOUND" } });
});

it("rejects a required policy without a version", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => envelope({ ...policy, policyVersion: "" })));
  await expect(getRecordingPolicy(SCHEDULE)).rejects.toBeInstanceOf(ApiFailure);
});

it("accepts a policy that applies to no recording without a version", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => envelope({ ...policy, recordingRequired: false, policyVersion: "" })));
  await expect(getRecordingPolicy(SCHEDULE)).resolves.toMatchObject({ recordingRequired: false });
});

it("accepts exactly the given version and nothing else", async () => {
  const fetcher = vi.fn(async (_url: string, _init?: RequestInit) =>
    envelope({ scheduleId: SCHEDULE, recordingConsentAt: "2026-11-23T09:00:00Z", policyVersion: "recording-policy-v1" }));
  vi.stubGlobal("fetch", fetcher);
  await expect(acceptRecordingConsent(SCHEDULE, "recording-policy-v1")).resolves.toMatchObject({ policyVersion: "recording-policy-v1" });
  const [url, init] = fetcher.mock.calls[0]!;
  expect(url).toMatch(/\/recording-consent$/);
  expect(init?.method).toBe("POST");
  expect(JSON.parse(String(init?.body))).toEqual({ accepted: true, policyVersion: "recording-policy-v1" });
});

it("carries the refusal code of a refused acceptance", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => failure(409, ["CONSENT_LOCKED"])));
  await expect(acceptRecordingConsent(SCHEDULE, "recording-policy-v1")).rejects.toMatchObject({ detail: { kind: "conflict", code: "CONSENT_LOCKED" } });
});
