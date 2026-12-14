import { describe, expect, it, vi } from "vitest";
import { attemptGates, attemptProblem, type AttemptConditions } from "./gates";

const editing: AttemptConditions = {
  opened: true, openFailed: false, answers: "saved",
  submissionOpened: true, submissionCanEdit: true, submission: { phase: "editing", error: null },
  answeringAllowed: true, timeUp: false, confirmOpen: false,
};
const handlers = { retryStorage: vi.fn(), confirmConflict: vi.fn(), recoverAnswers: vi.fn(), recoverSubmission: vi.fn(), openSubmit: vi.fn() };
const titleOf = (c: Partial<AttemptConditions>) => attemptProblem({ ...editing, ...c }, handlers)?.title ?? null;

describe("attemptGates", () => {
  it("lets an open, editable attempt answer and submit", () => {
    expect(attemptGates(editing)).toEqual({ storageError: false, canEdit: true, canSubmit: true });
  });

  it.each<[string, Partial<AttemptConditions>]>([
    ["suspended", { answeringAllowed: false }],
    ["out of time", { timeUp: true }],
    ["hydrating", { answers: "hydrating" }],
    ["in conflict", { answers: "conflict" }],
    ["signed out", { answers: "auth-required" }],
    ["unable to store", { openFailed: true }],
  ])("blocks answering and submitting while %s", (_, c) => {
    expect(attemptGates({ ...editing, ...c })).toMatchObject({ canEdit: false, canSubmit: false });
  });

  it("still lets an attempt needing recovery submit, but not edit", () => {
    expect(attemptGates({ ...editing, answers: "recovery-required" })).toMatchObject({ canEdit: false, canSubmit: true });
  });

  it("stops editing while the submit confirmation is open", () => {
    expect(attemptGates({ ...editing, confirmOpen: true })).toMatchObject({ canEdit: false, canSubmit: true });
  });

  it("keeps answering and submitting open while the exam service is unreachable", () => {
    expect(attemptGates({ ...editing, answers: "offline" })).toEqual({ storageError: false, canEdit: true, canSubmit: true });
  });
});

describe("attemptProblem", () => {
  it("shows nothing while the student can answer", () => {
    expect(titleOf({})).toBeNull();
  });

  it("asks nothing of the student during an outage: it is said quietly, not as a problem", () => {
    expect(titleOf({ answers: "offline" })).toBeNull();
  });

  it("puts storage failure before every other problem", () => {
    expect(titleOf({ openFailed: true, answers: "conflict", timeUp: true })).toBe("Answers could not be stored");
  });

  it("leaves a refused sign-in to the app's own panel", () => {
    expect(titleOf({ answers: "auth-required", timeUp: true })).toBeNull();
  });

  it("offers submitting alongside answer recovery when submission is still possible", () => {
    const problem = attemptProblem({ ...editing, answers: "recovery-required" }, handlers);
    expect(problem?.actions.map(a => a.label)).toEqual(["Recover answers", "Submit attempt"]);
  });

  it("says the attempt is not found, offering only to check again, when the exam service has no such attempt", () => {
    const problem = attemptProblem({ ...editing, answers: "recovery-required", attemptMissing: true }, handlers);
    expect(problem?.title).toBe("Exam attempt not found");
    expect(problem?.message).toBe("The exam service has no record of this attempt. Your answers are kept on this device. Contact your examiner.");
    expect(problem?.actions.map(a => a.label)).toEqual(["Check again"]);
    problem?.actions[0].onPress();
    expect(handlers.recoverAnswers).toHaveBeenCalled();
  });

  it("reports a submission error before the deadline", () => {
    expect(titleOf({ submission: { phase: "editing", error: "unconfirmed" }, timeUp: true })).toBe("Submission problem");
  });

  it("words a submission error from its code", () => {
    const problem = attemptProblem({ ...editing, submission: { phase: "recovery-required", error: "sign-in-required" } }, handlers);
    expect(problem?.message).toBe("Sign in again to recover submission. Saved work is retained.");
  });

  it("says time is up, then that the exam is submitting", () => {
    expect(titleOf({ timeUp: true })).toBe("Time is up");
    expect(titleOf({ submission: { phase: "submitting", error: null } })).toBe("Submitting your exam");
  });
});
