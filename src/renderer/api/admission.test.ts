import { expect, it, vi } from "vitest";
import type { LockdownApi, LockdownState } from "@shared/contracts/lockdown";
import { admitProtected, admitSchedule, verifyProtectedSubmission } from "./admission";

const admitting: LockdownState = { phase: "Admitting", sequence: 3, lockdownId: "00000000-0000-4000-8000-000000000001", deviceChallenge: "a".repeat(64), policyChallenge: "a".repeat(64), examId: "exam", candidateId: "candidate", policyId: "policy", policyVersion: 1, demoDeadline: 300000, admission: null, canAnswer: false, reason: null, suspensions: [], detectedApplications: [], staffChallenge: null, connectivity: "connected", statusChallenge: null, graceEndsAt: null };
function bridge() {
  const admitted = { schemaVersion: 1 as const, purpose: "exam-admission" as const, examId: "exam", candidateId: "candidate", sessionId: "existing-session", attemptId: "existing-attempt", lockdownId: admitting.lockdownId!, deviceChallenge: admitting.deviceChallenge!, policyChallenge: admitting.policyChallenge!, policyId: "policy", policyVersion: 1, issuedAt: 1000, expiresAt: 61000, serverTime: 1000, deadline: 1801000 };
  const api = { getState: vi.fn(), requestEntry: vi.fn(async () => ({ ok: true as const, state: admitting })), presentAdmission: vi.fn(async () => ({ ok: true as const, state: { ...admitting, phase: "Active" as const, admission: admitted, canAnswer: true } })), presentSubmission: vi.fn(), presentSessionStatus: vi.fn(), reportObservation: vi.fn(), requestResume: vi.fn(), requestStaffExit: vi.fn(), admissionFailed: vi.fn(), reconcileAttempt: vi.fn(), confirmSubmission: vi.fn(), emergencyExit: vi.fn(), resumeSignIn: vi.fn(), onState: () => () => {} } satisfies LockdownApi;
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

// --- Real schedule admission (ticket 18): main does the work, the renderer only asks to enter ---
import { openAdmittedAttempt } from "./attempt";
import { ApiFailure } from "./client";

const schedule = "11111111-1111-4111-8111-111111111111";
const scheduleState: LockdownState = { ...admitting, examId: schedule, candidateId: "33333333-3333-4333-8333-333333333333", policyId: "local-default" };

it("asks main to enter and receives the admission main built, without any evidence or network call of its own", async () => {
  const { api, admitted } = bridge();
  const built = { ...admitted, schemaVersion: 2 as const, scheduleId: schedule, enrollmentId: "22222222-2222-4222-8222-222222222222" };
  api.requestEntry.mockResolvedValue({ ok: true as const, state: { ...scheduleState, phase: "Active" as const, admission: built, canAnswer: true } });
  const fetcher = vi.fn();
  vi.stubGlobal("fetch", fetcher);
  expect(await admitSchedule("preflight", schedule, api)).toEqual(built);
  expect(api.presentAdmission).not.toHaveBeenCalled();
  expect(fetcher).not.toHaveBeenCalled();
});
it("reports an unconfirmed admission when main released the restrictions", async () => {
  const { api } = bridge();
  api.requestEntry.mockResolvedValue({ ok: true as const, state: { ...scheduleState, phase: "Released" as const } });
  await expect(admitSchedule("preflight", schedule, api)).rejects.toThrow("Reconcile the same attempt");
});
it("refuses an admission for a different schedule", async () => {
  const { api, admitted } = bridge();
  const other = { ...admitted, schemaVersion: 2 as const, scheduleId: "99999999-9999-4999-8999-999999999999", enrollmentId: "22222222-2222-4222-8222-222222222222" };
  api.requestEntry.mockResolvedValue({ ok: true as const, state: { ...scheduleState, phase: "Active" as const, admission: other, canAnswer: true } });
  await expect(admitSchedule("preflight", schedule, api)).rejects.toThrow("Reconcile the same attempt");
});
afterEach(() => { vi.unstubAllGlobals(); });
declare const __ATTEMPT_PROVIDER_CASES__: { cases: { name: string; response: string }[] };
it("opens only the admitted attempt with read requests and rejects a mismatched snapshot", async () => {
  const wire = JSON.parse(__ATTEMPT_PROVIDER_CASES__.cases.find(c => c.name === "existing")!.response);
  const base = wire.data;
  const admitted = { ...bridge().admitted, schemaVersion: 2 as const, scheduleId: base.examScheduleId, enrollmentId: base.enrollmentId, attemptId: base.attemptId, deadline: Date.parse(base.deadlineAt) };
  const respond = (data: unknown) => vi.fn().mockImplementation(async () => new Response(JSON.stringify({ ...wire, data }), { status: 200 }));
  const fetcher = respond(base);
  vi.stubGlobal("fetch", fetcher);
  const attempt = await openAdmittedAttempt(admitted, "Exam");
  expect(attempt.attemptId).toBe(admitted.attemptId);
  expect(fetcher.mock.calls.every(([, init]) => (init?.method ?? "GET") === "GET")).toBe(true);
  for (const wrong of [{ attemptId: crypto.randomUUID() }, { examScheduleId: crypto.randomUUID() }, { deadlineAt: "2000-01-01T02:00:00.000Z" }, { enrollmentId: crypto.randomUUID() }]) {
    vi.stubGlobal("fetch", respond({ ...base, ...wrong }));
    await expect(openAdmittedAttempt(admitted, "Exam")).rejects.toBeInstanceOf(ApiFailure);
  }
});

it("asks main to confirm a schedule's submission and relays no receipt or signed document", async () => {
  const { api, admitted } = bridge();
  const transport = vi.fn();
  api.confirmSubmission.mockResolvedValue({ ok: true as const, state: { ...admitting, phase: "Released" as const, reason: "verified-submission" } });
  await verifyProtectedSubmission({ ...admitted, schemaVersion: 2 }, new AbortController().signal, false, api, transport);
  expect(api.confirmSubmission).toHaveBeenCalledWith({ requestId: expect.any(String), lockdownId: admitted.lockdownId });
  expect(transport).not.toHaveBeenCalled();
  expect(api.presentSubmission).not.toHaveBeenCalled();
});

it("does not treat a refused or non-release confirmation as verified", async () => {
  const { api, admitted } = bridge();
  api.confirmSubmission.mockResolvedValue({ ok: false as const, error: "DENIED" as const, retryable: false });
  await expect(verifyProtectedSubmission({ ...admitted, schemaVersion: 2 }, new AbortController().signal, false, api, vi.fn())).rejects.toThrow();
  api.confirmSubmission.mockResolvedValue({ ok: true as const, state: { ...admitting, phase: "Released" as const, reason: "emergency-exit" } });
  await expect(verifyProtectedSubmission({ ...admitted, schemaVersion: 2 }, new AbortController().signal, false, api, vi.fn())).rejects.toThrow();
});
