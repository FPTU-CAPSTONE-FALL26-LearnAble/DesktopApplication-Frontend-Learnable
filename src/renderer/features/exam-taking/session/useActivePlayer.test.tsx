import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { AttemptSnapshot } from "@shared/domain/attempt";
import { serverClock } from "@/lib/time/serverClock";
import { announce } from "@/shared/a11y/announcer";
import { CAMERA_RESUMED_BANNER_MS, useActivePlayer, type ActivePlayerInput } from "./useActivePlayer";

declare const __ATTEMPT_PROVIDER_CASES__: { cases: { name: string; response: string }[] };
const snapshot = () => JSON.parse(__ATTEMPT_PROVIDER_CASES__.cases.find(c => c.name === "single-created")!.response).data as AttemptSnapshot;

// The engines are faked: this tests what the screen's logic does with them, not the engines.
const engines = vi.hoisted(() => ({
  attempt: { select: vi.fn(), setSelection: vi.fn(), clear: vi.fn(), setCode: vi.fn(), setText: vi.fn(), setEditingAllowed: vi.fn(),
    retryStorage: vi.fn(), confirmConflict: vi.fn(), recover: vi.fn(), savedRevision: vi.fn() },
  submission: { canEdit: true, request: vi.fn(async () => {}), retry: vi.fn(), recoverFinalization: vi.fn(async () => {}) },
  deadlineAt: "",
}));
vi.mock("./useAttemptSession", () => ({
  useAttemptSession: () => ({
    attempt: engines.attempt, submission: engines.submission, answers: { status: "saved", answers: {} },
    submissionState: { phase: "editing" }, deadlineAt: engines.deadlineAt, openFailed: false, retryStorage: vi.fn(),
  }),
}));
// The activity log and the camera recorder are faked too: what matters is what the screen tells them.
const logged = vi.hoisted(() => ({ record: vi.fn(), end: vi.fn() }));
vi.mock("./useActivityLog", () => ({ useActivityLog: () => logged }));
const recording = vi.hoisted(() => ({ onNotice: undefined as undefined | ((notice: "started" | "resumed" | "unavailable" | "denied") => void) }));
vi.mock("./useProctoringRecording", () => ({
  useProctoringRecording: (...args: unknown[]) => { recording.onNotice = args[5] as typeof recording.onNotice; },
}));

vi.mock("@/shared/a11y/announcer", () => ({ announce: vi.fn() }));

const data = snapshot();
const question = data.questions[0]!;
const input = (overrides: Partial<ActivePlayerInput> = {}): ActivePlayerInput => ({
  snapshot: data, candidateId: "c", title: "Exam", answeringAllowed: true, deviceResult: null, ...overrides,
});
beforeEach(() => {
  const now = Date.now();
  serverClock.sync(new Date(now).toISOString(), now, now);
  engines.deadlineAt = new Date(now + 30 * 60_000).toISOString();
});
afterEach(() => { vi.clearAllMocks(); localStorage.clear(); });

it("passes edits to the answers engine while the student may answer", () => {
  const { result } = renderHook(() => useActivePlayer(input()));
  expect(result.current.canEdit).toBe(true);
  act(() => result.current.select(question.attemptQuestionId, question.options[0]!.optionId));
  expect(engines.attempt.select).toHaveBeenCalledWith(question.attemptQuestionId, question.options[0]!.optionId);
  expect(engines.attempt.setEditingAllowed).toHaveBeenLastCalledWith(true);
});

it("drops edits and offers no submission while answering is paused", () => {
  const { result } = renderHook(() => useActivePlayer(input({ answeringAllowed: false })));
  act(() => result.current.select(question.attemptQuestionId, question.options[0]!.optionId));
  act(() => result.current.clear(question.attemptQuestionId));
  expect(engines.attempt.select).not.toHaveBeenCalled();
  expect(engines.attempt.clear).not.toHaveBeenCalled();
  expect(result.current.goToSubmission).toBeUndefined();
  expect(engines.attempt.setEditingAllowed).toHaveBeenLastCalledWith(false);
});

it("goes to the review page first, then opens the confirmation from there", () => {
  const { result } = renderHook(() => useActivePlayer(input()));
  act(() => result.current.goToSubmission!());
  expect(result.current.navigation.view).toBe("review");
  expect(result.current.confirmOpen).toBe(false);
  act(() => result.current.goToSubmission!());
  expect(result.current.confirmOpen).toBe(true);
});

it("opens the confirmation, blocks edits while it is open, and submits on confirm", () => {
  const { result } = renderHook(() => useActivePlayer(input()));
  act(() => result.current.setNavigation({ questionId: null, view: "review", filter: "all" }));
  act(() => result.current.goToSubmission!());
  expect(result.current.confirmOpen).toBe(true);
  expect(result.current.canEdit).toBe(false);
  act(() => result.current.confirmSubmit());
  expect(engines.submission.request).toHaveBeenCalledOnce();
});

it("finalizes the submission when time is up, and stops edits", () => {
  engines.deadlineAt = new Date(Date.now() - 1000).toISOString();
  const { result } = renderHook(() => useActivePlayer(input()));
  expect(result.current.timeUp).toBe(true);
  expect(result.current.canEdit).toBe(false);
  expect(engines.submission.recoverFinalization).toHaveBeenCalledOnce();
});

it("hides and shows the remaining time in place", () => {
  const { result } = renderHook(() => useActivePlayer(input()));
  expect(result.current.timeLimit).toMatchObject({ deadlineAt: engines.deadlineAt });
  act(() => result.current.selectSetting("remainingTime"));
  expect(result.current.timeLimit).toBeUndefined();
  act(() => result.current.selectSetting("remainingTime"));
  expect(result.current.timeLimit).toBeDefined();
});

it("leaves an outage to the lockdown banner when the lockdown reports it", () => {
  expect(renderHook(() => useActivePlayer(input({ connectivity: "interrupted" }))).result.current.lockdownReportsOutage).toBe(true);
  expect(renderHook(() => useActivePlayer(input({ connectivity: "connected" }))).result.current.lockdownReportsOutage).toBe(false);
});

it("logs a camera that was not working at the device check, once", () => {
  const deviceResult = { cameraOk: false, cameraProblem: "no-camera" as const, gestureAvailable: false, gestures: {} as never,
    audioOk: true, cameraDeviceId: null, audioOutputDeviceId: "out-1" };
  const { rerender } = renderHook(() => useActivePlayer(input({ deviceResult })));
  rerender();
  const camera = logged.record.mock.calls.filter(([signal]) => signal.type === "CAMERA_UNAVAILABLE");
  expect(camera).toEqual([[{ type: "CAMERA_UNAVAILABLE", metadata: { reasonCode: "DeviceMissing" } }]]);
});

it("logs nothing about a camera that passed the device check", () => {
  const deviceResult = { cameraOk: true, cameraProblem: null, gestureAvailable: false, gestures: {} as never,
    audioOk: true, cameraDeviceId: "cam-1", audioOutputDeviceId: "out-1" };
  renderHook(() => useActivePlayer(input({ deviceResult })));
  expect(logged.record).not.toHaveBeenCalledWith(expect.objectContaining({ type: "CAMERA_UNAVAILABLE" }));
});

it("logs the recording camera being lost, blocked and back", () => {
  renderHook(() => useActivePlayer(input()));
  act(() => {
    recording.onNotice?.("started");
    recording.onNotice?.("unavailable");
    recording.onNotice?.("resumed");
    recording.onNotice?.("denied");
  });
  expect(logged.record.mock.calls.map(([signal]) => signal).filter(s => s.type.startsWith("CAMERA_"))).toEqual([
    { type: "CAMERA_UNAVAILABLE", metadata: { reasonCode: "DeviceDisconnected" } },
    { type: "CAMERA_RESTORED", metadata: {} },
    { type: "CAMERA_UNAVAILABLE", metadata: { reasonCode: "PermissionDenied" } },
  ]);
});

it("tracks camera failure and recovery for the visible banner, auto-clearing the recovery notice", () => {
  vi.useFakeTimers();
  try {
    const { result } = renderHook(() => useActivePlayer(input()));
    expect(result.current.cameraNotice).toBeNull();

    act(() => recording.onNotice?.("started"));
    expect(result.current.cameraNotice).toBeNull();

    act(() => recording.onNotice?.("unavailable"));
    expect(result.current.cameraNotice).toBe("unavailable");

    act(() => recording.onNotice?.("denied"));
    expect(result.current.cameraNotice).toBe("denied");

    act(() => recording.onNotice?.("resumed"));
    expect(result.current.cameraNotice).toBe("resumed");

    act(() => { vi.advanceTimersByTime(CAMERA_RESUMED_BANNER_MS); });
    expect(result.current.cameraNotice).toBeNull();
  } finally {
    vi.useRealTimers();
  }
});

it("says where a restarted exam reopened and the time left, once, when it skips the contents", () => {
  localStorage.setItem(`learnable.exam.c.${data.attemptId}.position`, JSON.stringify({ view: "question", questionId: question.attemptQuestionId }));
  const { result, rerender } = renderHook(() => useActivePlayer(input()));
  expect(result.current.navigation).toMatchObject({ view: "question", questionId: question.attemptQuestionId });
  expect(announce).toHaveBeenCalledWith("Exam resumed on question 1. Your answers are kept. Time remaining: about 30 minutes.");
  rerender();
  expect(vi.mocked(announce).mock.calls.filter(([text]) => String(text).startsWith("Exam resumed"))).toHaveLength(1);
});

it("says nothing extra when the exam opens on the contents, where the heading reads the time left", () => {
  renderHook(() => useActivePlayer(input()));
  expect(vi.mocked(announce).mock.calls.some(([text]) => String(text).startsWith("Exam resumed"))).toBe(false);
});
