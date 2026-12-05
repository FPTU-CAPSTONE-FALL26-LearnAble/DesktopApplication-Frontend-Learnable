import { afterEach, expect, it, vi } from "vitest";
import { realTestDayPorts } from "./runtime";
import { testDayStore } from "./store/testDayStore";
import { initialState } from "./machine/types";
import { useAuthStore } from "@/features/auth";
import type { LockdownState } from "@shared/contracts/lockdown";

// Signing in also reads the student's shortcuts; this test counts only the attempt's own requests.
vi.mock("./userShortcuts", () => ({ loadUserShortcuts: vi.fn(async () => {}), clearUserShortcuts: vi.fn() }));

declare const __ATTEMPT_PROVIDER_CASES__: { cases: { name: string; response: string }[] };
afterEach(() => { delete window.learnable; vi.unstubAllGlobals(); useAuthStore.setState({ user: null }); testDayStore.setState({ state: initialState }); });

it("recovers a failed snapshot read using main's existing schedule admission without admitting or starting again, keeping its deadline", async () => {
  const wire = __ATTEMPT_PROVIDER_CASES__.cases.find(c => c.name === "resumed")!;
  const snapshot = JSON.parse(wire.response).data;
  const scheduleId = snapshot.examScheduleId;
  useAuthStore.setState({ user: { id: "student", fullName: "Student", email: "s@example.test", role: "student" } });
  testDayStore.setState({ state: { step: "startError", context: { ...initialState.context,
    enrollment: { scheduleId, examName: "Exam", subjectCode: "Unknown", subjectName: "Unknown", room: "Room", seat: "Unknown", durationMinutes: null, scheduleStatus: "Open", shiftStart: "start", shiftEnd: "end", checkInOpensAt: "start" } } } });
  const mainState: LockdownState = { phase: "Active", sequence: 5, lockdownId: "owned", deviceChallenge: "challenge", policyChallenge: "policy", examId: scheduleId, candidateId: "student", policyId: "policy", policyVersion: 1, demoDeadline: null, canAnswer: true, reason: null, suspensions: [], detectedApplications: [], connectivity: "connected", graceEndsAt: null,
    admission: { schemaVersion: 2, purpose: "exam-admission", scheduleId, enrollmentId: snapshot.enrollmentId, sessionId: snapshot.attemptId, attemptId: snapshot.attemptId, examId: scheduleId, candidateId: "student", lockdownId: "owned", deviceChallenge: "challenge", policyChallenge: "policy", policyId: "policy", policyVersion: 1, issuedAt: 0, expiresAt: 60000, serverTime: Date.parse(snapshot.serverNow), deadline: Date.parse(snapshot.deadlineAt) } };
  const requestEntry = vi.fn();
  const reconcileAttempt = vi.fn(async () => ({ ok: true as const, state: mainState }));
  window.learnable = { lockdown: { getState: async () => mainState, requestEntry, reconcileAttempt } } as unknown as NonNullable<Window["learnable"]>;
  const fetcher = vi.fn().mockRejectedValueOnce(new TypeError("lost snapshot read"))
    .mockImplementation(async () => new Response(wire.response));
  vi.stubGlobal("fetch", fetcher);
  await expect(realTestDayPorts.protectedAdmission!(scheduleId)).rejects.toMatchObject({ detail: { kind: "network" } });
  const recovered = await realTestDayPorts.protectedAdmission!(scheduleId);
  expect(recovered.attempt).toEqual(snapshot);
  expect(recovered.endsAt).toBe(snapshot.deadlineAt);
  expect(requestEntry).not.toHaveBeenCalled();
  // Only reads of the admitted attempt: no ordinary start and no by-schedule lookup that could fall back to creation.
  expect(fetcher.mock.calls.map(([url, init]) => [url, init.method ?? "GET"])).toEqual([
    [`/api/v1/exam-attempts/${snapshot.attemptId}`, "GET"],
    [`/api/v1/exam-attempts/${snapshot.attemptId}`, "GET"],
  ]);
  // Main re-reads the admitted attempt itself before the session is accepted.
  expect(reconcileAttempt).toHaveBeenCalledWith(expect.objectContaining({ lockdownId: "owned" }));
  mainState.candidateId = "another-student";
  await expect(realTestDayPorts.protectedAdmission!(scheduleId)).rejects.toThrow();
  expect(fetcher).toHaveBeenCalledTimes(2);
});
