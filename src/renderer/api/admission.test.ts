import { expect, it, vi } from "vitest";
import type { LockdownApi, LockdownState } from "@shared/contracts/lockdown";
import { admitProtected } from "./admission";

const admitting: LockdownState = { phase: "Admitting", sequence: 3, lockdownId: "00000000-0000-4000-8000-000000000001", deviceChallenge: "a".repeat(64), policyChallenge: "a".repeat(64), examId: "exam", candidateId: "candidate", policyId: "policy", policyVersion: 1, demoDeadline: 300000, admission: null, canAnswer: false, reason: null, suspensions: [], detectedApplications: [], staffChallenge: null, connectivity: "connected", statusChallenge: null, graceEndsAt: null };
function bridge() {
  const admitted = { schemaVersion: 1 as const, purpose: "exam-admission" as const, examId: "exam", candidateId: "candidate", sessionId: "existing-session", attemptId: "existing-attempt", lockdownId: admitting.lockdownId!, deviceChallenge: admitting.deviceChallenge!, policyChallenge: admitting.policyChallenge!, policyId: "policy", policyVersion: 1, issuedAt: 1000, expiresAt: 61000, serverTime: 1000, deadline: 1801000 };
  const api = { getState: vi.fn(), requestEntry: vi.fn(async () => ({ ok: true as const, state: admitting })), presentAdmission: vi.fn(async () => ({ ok: true as const, state: { ...admitting, phase: "Active" as const, admission: admitted, canAnswer: true } })), presentSubmission: vi.fn(), presentSessionStatus: vi.fn(), reportObservation: vi.fn(), requestResume: vi.fn(), requestStaffExit: vi.fn(), admissionFailed: vi.fn(), emergencyExit: vi.fn(), onState: () => () => {} } satisfies LockdownApi;
  return { api, admitted };
}
it("requests restrictions before admission and reconciles a dropped response with the same lockdown", async () => {
  const { api, admitted } = bridge();
  const attempts: boolean[] = [];
  const transport = vi.fn(async (state: LockdownState, reconcile: boolean) => {
    expect(api.requestEntry).toHaveBeenCalledOnce();
    expect(api.presentAdmission).not.toHaveBeenCalled();
    expect(state.lockdownId).toBe(admitting.lockdownId);
    attempts.push(reconcile);
    if (!reconcile) throw new Error("Lost response after service created attempt");
    return { keyId: "service", payload: "signed-existing-attempt", signature: "transport-only" };
  });
  expect(await admitProtected("preflight", api, transport)).toEqual(admitted);
  expect(attempts).toEqual([false, true]);
  expect(api.admissionFailed).not.toHaveBeenCalled();
});
it("releases when reconciliation is unavailable and never retries admission creation", async () => {
  const { api } = bridge();
  const transport = vi.fn(async () => { throw new Error("Unavailable"); });
  await expect(admitProtected("preflight", api, transport)).rejects.toThrow("Reconcile the same attempt");
  expect(transport.mock.calls).toHaveLength(2);
  expect(api.admissionFailed).toHaveBeenCalledWith(expect.objectContaining({ lockdownId: admitting.lockdownId }));
  expect(api.presentAdmission).not.toHaveBeenCalled();
});
it("does not contact admission before restrictions are established", async () => {
  const { api } = bridge();
  api.requestEntry.mockResolvedValue({ ok: true, state: { ...admitting, phase: "Released" } });
  const transport = vi.fn();
  await expect(admitProtected("preflight", api, transport)).rejects.toThrow("Entry blocked");
  expect(transport).not.toHaveBeenCalled();
});

// --- Backend schedule admission (ticket 18) ---
import { afterEach } from "vitest";
import { tokenStore } from "@/lib/auth/tokenStore";
import { admitScheduleProtected, requestScheduleEvidence, setLockdownBinding } from "./admission";
import { getAttempt, openAdmittedAttempt } from "./attempt";
import { ApiFailure } from "./client";
afterEach(async () => { vi.unstubAllGlobals(); setLockdownBinding(null); await tokenStore.clear(); });

const schedule = "11111111-1111-4111-8111-111111111111";
const envelope = { keyId: "backend", payload: "{}", signature: "A".repeat(86) + "==" };
const scheduleState: LockdownState = { ...admitting, examId: schedule, candidateId: "33333333-3333-4333-8333-333333333333", policyId: "exam-policy.default" };

it("posts exactly the main-owned binding to the schedule's admission route with the bearer token", async () => {
  await tokenStore.set("student-token");
  const fetcher = vi.fn().mockImplementation(async () => new Response(JSON.stringify(envelope), { status: 200 }));
  vi.stubGlobal("fetch", fetcher);
  await requestScheduleEvidence(schedule, false, scheduleState);
  const [url, init] = fetcher.mock.calls[0];
  expect(url).toBe(`/api/v1/me/exam-schedules/${schedule}/exam-admission`);
  expect(init).toMatchObject({ method: "POST", cache: "no-store", redirect: "error", headers: { Authorization: "Bearer student-token" } });
  expect(JSON.parse(init.body)).toEqual({ lockdownId: scheduleState.lockdownId, deviceChallenge: scheduleState.deviceChallenge, policyChallenge: scheduleState.policyChallenge, policyId: "exam-policy.default", policyVersion: 1 });
  await requestScheduleEvidence(schedule, true, scheduleState);
  expect(fetcher.mock.calls[1][0]).toBe(`/api/v1/me/exam-schedules/${schedule}/exam-admission-status`);
  expect(fetcher.mock.calls[1][1].body).toBe(init.body);
});
it("recovers a lost schedule admission response through the read-only lookup and never starts an attempt", async () => {
  await tokenStore.set("student-token");
  const { api, admitted } = bridge();
  const scheduled = { ...admitted, schemaVersion: 2 as const, scheduleId: schedule, enrollmentId: "22222222-2222-4222-8222-222222222222" };
  api.presentAdmission.mockResolvedValue({ ok: true as const, state: { ...scheduleState, phase: "Active" as const, admission: scheduled, canAnswer: true } } as never);
  const fetcher = vi.fn().mockRejectedValueOnce(new TypeError("response lost")).mockResolvedValue(new Response(JSON.stringify(envelope), { status: 200 }));
  vi.stubGlobal("fetch", fetcher);
  api.requestEntry.mockResolvedValue({ ok: true as const, state: scheduleState });
  const admission = await admitScheduleProtected("preflight", schedule, api);
  expect(admission).toEqual(scheduled);
  expect(fetcher.mock.calls.map(([url]) => url)).toEqual([`/api/v1/me/exam-schedules/${schedule}/exam-admission`, `/api/v1/me/exam-schedules/${schedule}/exam-admission-status`]);
  expect(fetcher.mock.calls.some(([url]) => String(url).endsWith("/attempt"))).toBe(false);
});
it("releases when neither admission nor the read-only lookup answers, without any ordinary start", async () => {
  const { api } = bridge();
  api.requestEntry.mockResolvedValue({ ok: true as const, state: scheduleState });
  const fetcher = vi.fn().mockRejectedValue(new TypeError("offline"));
  vi.stubGlobal("fetch", fetcher);
  await expect(admitScheduleProtected("preflight", schedule, api)).rejects.toThrow("Reconcile the same attempt");
  expect(api.admissionFailed).toHaveBeenCalledOnce();
  expect(fetcher).toHaveBeenCalledTimes(2);
});
it("carries the admitted lockdown on attempt requests and only while a binding is held", async () => {
  const wire = { ok: true, status: 200 };
  const fetcher = vi.fn().mockImplementation(async () => new Response("{}", wire));
  vi.stubGlobal("fetch", fetcher);
  await getAttempt("55555555-5555-4555-8555-555555555555").catch(() => {});
  expect(fetcher.mock.calls[0][1].headers).not.toHaveProperty("X-Lockdown-Id");
  setLockdownBinding(scheduleState.lockdownId);
  await getAttempt("55555555-5555-4555-8555-555555555555").catch(() => {});
  expect(fetcher.mock.calls[1][1].headers).toMatchObject({ "X-Lockdown-Id": scheduleState.lockdownId });
});
declare const __ATTEMPT_PROVIDER_CASES__: { cases: { name: string; response: string }[] };
it("opens only the admitted attempt with read requests and rejects a mismatched snapshot", async () => {
  const wire = JSON.parse(__ATTEMPT_PROVIDER_CASES__.cases.find(c => c.name === "existing")!.response);
  const base = wire.data;
  const admitted = { ...bridge().admitted, schemaVersion: 2 as const, scheduleId: base.examScheduleId, enrollmentId: base.enrollmentId, attemptId: base.attemptId, deadline: Date.parse(base.deadlineAt) };
  const respond = (data: unknown) => vi.fn().mockImplementation(async () => new Response(JSON.stringify({ ...wire, data }), { status: 200 }));
  const fetcher = respond(base);
  vi.stubGlobal("fetch", fetcher);
  const session = await openAdmittedAttempt(admitted, "Exam");
  expect(session.sessionId).toBe(admitted.attemptId);
  expect(fetcher.mock.calls.every(([, init]) => (init?.method ?? "GET") === "GET")).toBe(true);
  for (const wrong of [{ attemptId: crypto.randomUUID() }, { examScheduleId: crypto.randomUUID() }, { deadlineAt: "2000-01-01T02:00:00.000Z" }, { enrollmentId: crypto.randomUUID() }]) {
    vi.stubGlobal("fetch", respond({ ...base, ...wrong }));
    await expect(openAdmittedAttempt(admitted, "Exam")).rejects.toBeInstanceOf(ApiFailure);
  }
});
