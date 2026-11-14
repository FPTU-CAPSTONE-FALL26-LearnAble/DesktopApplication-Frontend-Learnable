import { DEFAULT_GESTURE_SETTINGS } from "@shared/domain/gestures";
import { afterEach, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import type { PlayerAttempt } from "@shared/domain/exam";
import type { DeviceResult } from "@shared/domain/devices";
import type { LockdownState } from "@shared/contracts/lockdown";
import type { ExamChoice } from "@shared/domain/enrollment";
import { ExamEntryRoute } from "./ExamEntryRoute";

const state = vi.hoisted(() => ({ handoff: { attempt: null as PlayerAttempt | null, deviceResult: null as DeviceResult | null, enrollment: undefined as ExamChoice | undefined }, exam: vi.fn((_props: unknown) => null) }));
vi.mock("@/features/exam-day", () => ({ useExamHandoff: () => state.handoff, signOutAll: vi.fn(async () => {}) }));
vi.mock("@/features/exam-taking", () => ({ ExamRoute: (props: unknown) => state.exam(props) }));
vi.mock("@/features/auth", () => ({ useAuthStore: (select: (state: { user: { id: string; fullName: string } }) => unknown) => select({ user: { id: "candidate", fullName: "Actual student" } }) }));
afterEach(() => { cleanup(); state.exam.mockClear(); state.handoff.enrollment = undefined; delete window.learnable; });
function renderAt(id: string) { return render(<MemoryRouter initialEntries={[`/thi/${id}`]}><Routes><Route path="/thi/:attemptId" element={<ExamEntryRoute />} /></Routes></MemoryRouter>); }
function desktop(sessionId = "current", candidateId = "candidate") {
  const value: LockdownState = { phase: "Active", sequence: 5, lockdownId: "owned", deviceChallenge: "challenge", policyChallenge: "policy-challenge", examId: "exam", candidateId, policyId: "policy", policyVersion: 1, demoDeadline: 300000, suspensions: [], detectedApplications: [], staffChallenge: null, connectivity: "connected", statusChallenge: null, graceEndsAt: null, admission: { schemaVersion: 1, purpose: "exam-admission", sessionId, candidateId, examId: "exam", attemptId: "attempt", lockdownId: "owned", deviceChallenge: "challenge", policyChallenge: "policy-challenge", policyId: "policy", policyVersion: 1, issuedAt: 0, expiresAt: 60000, serverTime: 0, deadline: 1800000 }, canAnswer: true, reason: null };
  let listener: (value: LockdownState) => void = () => {};
  const unsubscribe = vi.fn();
  window.learnable = { lockdown: { getState: async () => value, onState: (fn: typeof listener) => { listener = fn; return unsubscribe; } } } as unknown as NonNullable<Window["learnable"]>;
  return { update: (change: Partial<LockdownState>) => { act(() => listener({ ...value, ...change })); }, unsubscribe };
}
it("keeps the player unavailable without verified desktop admission", () => {
  renderAt("current");
  expect(screen.getByRole("status")).toHaveTextContent("Answering is blocked");
  expect(state.exam).not.toHaveBeenCalled();
});
it.each([["other", "candidate"], ["current", "other"]])("rejects admission for a different session/candidate", async (session, candidate) => {
  desktop(session, candidate); renderAt("current");
  await screen.findByText(/A released demo requires/);
  expect(state.exam).not.toHaveBeenCalled();
});
it("hands matching devices to the admitted player and locks editing on suspension without discarding its session", async () => {
  const attempt: PlayerAttempt = { attemptId: "current", examName: "Exam", durationMinutes: 90, endsAt: "end" };
  const deviceResult: DeviceResult = { cameraOk: true, audioOk: true, gestureAvailable: true, cameraDeviceId: "selected", audioOutputDeviceId: "speaker", gestures: DEFAULT_GESTURE_SETTINGS };
  state.handoff = { attempt, deviceResult, enrollment: undefined };
  const b = desktop(); const view = renderAt("current");
  await waitFor(() => expect(state.exam).toHaveBeenLastCalledWith(expect.objectContaining({ knownAttempt: attempt, deviceResult, answeringAllowed: true, authoritativeDeadline: 1800000 })));
  b.update({ phase: "Suspended", sequence: 6, canAnswer: false });
  expect(state.exam).toHaveBeenLastCalledWith(expect.objectContaining({ knownAttempt: attempt, answeringAllowed: false }));
  b.update({ phase: "Active", sequence: 4, canAnswer: true });
  expect(state.exam).toHaveBeenLastCalledWith(expect.objectContaining({ answeringAllowed: false }));
  view.unmount(); expect(b.unsubscribe).toHaveBeenCalledOnce();
});

it("binds backend recovery to the signed attempt identity while keeping the signed session identity distinct", async () => {
  state.handoff.enrollment = { scheduleId: "exam", examName: "Exam", subjectCode: "Unknown", subjectName: "Unknown", room: "Room", seat: "Unknown", durationMinutes: null, scheduleStatus: "Open", shiftStart: "start", shiftEnd: "end", checkInOpensAt: "start" };
  desktop("signed-session");
  renderAt("attempt");
  await waitFor(() => expect(state.exam).toHaveBeenCalledWith(expect.objectContaining({ backendAttempt: true, authoritativeDeadline: 1800000 })));
});
