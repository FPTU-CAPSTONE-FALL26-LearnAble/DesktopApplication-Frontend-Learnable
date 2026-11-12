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
