import { afterEach, expect, it, vi } from "vitest";
import { realTestDayPorts } from "./runtime";
import { testDayStore } from "./store/testDayStore";
import { initialState } from "./machine/types";
import { useAuthStore } from "@/features/auth";
import type { LockdownState } from "@shared/contracts/lockdown";

declare const __ATTEMPT_PROVIDER_CASES__: { cases: { name: string; response: string }[] };
afterEach(() => { delete window.learnable; vi.unstubAllGlobals(); useAuthStore.setState({ user: null }); testDayStore.setState({ state: initialState }); });

it("recovers a failed snapshot read using main's existing admission without admitting again or changing its deadline", async () => {
  const wire = __ATTEMPT_PROVIDER_CASES__.cases.find(c => c.name === "resumed")!;
  const snapshot = JSON.parse(wire.response).data;
  const scheduleId = snapshot.examScheduleId;
  useAuthStore.setState({ user: { id: "student", fullName: "Student", email: "s@example.test", role: "student" } });
  testDayStore.setState({ state: { step: "startError", context: { ...initialState.context,
    enrollment: { scheduleId, enrollmentId: null, examName: "Exam", subjectCode: "Unknown", subjectName: "Unknown", room: "Room", seat: "Unknown", durationMinutes: null, status: null, scheduleStatus: "Open", shiftStart: "start", shiftEnd: "end", checkInOpensAt: "start" } } } });
  const mainState: LockdownState = { phase: "Active", sequence: 5, lockdownId: "owned", deviceChallenge: "challenge", policyChallenge: "policy", examId: scheduleId, candidateId: "student", policyId: "policy", policyVersion: 1, demoDeadline: null, canAnswer: true, reason: null, suspensions: [], detectedApplications: [], staffChallenge: null, connectivity: "connected", statusChallenge: null, graceEndsAt: null,
    admission: { schemaVersion: 1, purpose: "exam-admission", sessionId: "distinct-signed-session", attemptId: snapshot.attemptId, examId: scheduleId, candidateId: "student", lockdownId: "owned", deviceChallenge: "challenge", policyChallenge: "policy", policyId: "policy", policyVersion: 1, issuedAt: 0, expiresAt: 60000, serverTime: Date.parse(snapshot.serverNow), deadline: Date.parse(snapshot.deadlineAt) } };
  const requestEntry = vi.fn();
  window.learnable = { lockdown: { getState: async () => mainState, requestEntry } } as unknown as NonNullable<Window["learnable"]>;
  const fetcher = vi.fn().mockRejectedValueOnce(new TypeError("lost snapshot read"))
    .mockImplementation(async () => new Response(wire.response));
  vi.stubGlobal("fetch", fetcher);
  await expect(realTestDayPorts.protectedAdmission!(scheduleId)).rejects.toMatchObject({ detail: { kind: "network" } });
  const recovered = await realTestDayPorts.protectedAdmission!(scheduleId);
  expect(recovered.attempt).toEqual(snapshot);
  expect(recovered.endsAt).toBe(snapshot.deadlineAt);
  expect(requestEntry).not.toHaveBeenCalled();
  expect(fetcher.mock.calls.map(([url, init]) => [url, init.method ?? "GET"])).toEqual([
    [`/api/v1/me/exam-schedules/${scheduleId}/attempt`, "GET"],
    [`/api/v1/me/exam-schedules/${scheduleId}/attempt`, "GET"],
    [`/api/v1/exam-attempts/${snapshot.attemptId}`, "GET"],
  ]);
  mainState.candidateId = "another-student";
  await expect(realTestDayPorts.protectedAdmission!(scheduleId)).rejects.toThrow();
  expect(fetcher).toHaveBeenCalledTimes(3);
});
