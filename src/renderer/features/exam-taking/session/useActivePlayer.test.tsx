import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { AttemptSnapshot } from "@shared/domain/attempt";
import { serverClock } from "@/lib/time/serverClock";
import { useActivePlayer, type ActivePlayerInput } from "./useActivePlayer";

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

const data = snapshot();
const question = data.questions[0]!;
const input = (overrides: Partial<ActivePlayerInput> = {}): ActivePlayerInput => ({
  snapshot: data, candidateId: "c", title: "Exam", answeringAllowed: true, deviceResult: null, ...overrides,
});
beforeEach(() => {
  serverClock.sync(new Date().toISOString(), Date.now(), Date.now());
  engines.deadlineAt = new Date(Date.now() + 30 * 60_000).toISOString();
});
afterEach(() => vi.clearAllMocks());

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
