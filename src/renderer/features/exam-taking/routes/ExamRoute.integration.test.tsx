import { IDBFactory } from "fake-indexeddb";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router";
import type { Admission } from "@shared/contracts/lockdown";
import type { ExamQuestion, PlayerAttempt } from "@shared/domain/exam";
import { ApiFailure } from "@/api/client";
import { openAnswerStorage } from "@/lib/autosave/answerStorage";
import { vi as copy } from "@/shared/strings/vi";
import { createAttemptStorage, createProtectedAttemptStorage } from "../persistence/attemptStorage";
import { ExamRoute } from "./ExamRoute";

// Keep the production queue, hooks, controller and IndexedDB transactions together.
// Only HTTP and the physical gesture recognizer are replaced at the outer boundary.
const api = vi.hoisted(() => ({ getExamSession: vi.fn(), getSessionQuestions: vi.fn(), saveAnswer: vi.fn(), submitExam: vi.fn() }));
vi.mock("@/api/exam", () => api);
vi.mock("@/api/proctoring", () => ({ logProctoringEvent: vi.fn(async () => ({ logged: true })) }));
vi.mock("@/lib/gesture/recognizer", () => ({ startGestureRecognition: vi.fn() }));
const announcements = vi.hoisted(() => vi.fn());
vi.mock("@/shared/a11y/announcer", () => ({ announce: announcements }));
const attempt: PlayerAttempt = { attemptId: "integrated", examName: "Integration exam", durationMinutes: 60, endsAt: new Date(Date.now() + 60 * 60_000).toISOString() };
const questions: ExamQuestion[] = [{ id: "q1", stem: "Choose a collection", options: [
  { id: "server-set", letter: "A", text: "HashSet" }, { id: "server-list", letter: "B", text: "ArrayList" },
] }];
function signedAdmission(deadline: number): Admission {
  return { schemaVersion: 1, purpose: "exam-admission", examId: "exam", candidateId: "student",
    attemptId: "attempt", sessionId: attempt.attemptId, lockdownId: "lockdown", policyId: "policy", policyVersion: 1,
    deviceChallenge: "a".repeat(64), policyChallenge: "b".repeat(64), deadline,
    serverTime: Date.now(), issuedAt: Date.now(), expiresAt: Date.now() + 60000 };
}
const receipt = { submittedAt: "2026-10-31T03:00:00.000Z" };
let online: boolean;
function mountAttempt(admission?: Admission) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const tree = (answeringAllowed: boolean) => <QueryClientProvider client={client}><MemoryRouter initialEntries={["/thi/integrated"]}>
    <Routes><Route path="/thi/:attemptId" element={<ExamRoute candidateId="student" candidateName="Integration student" knownAttempt={attempt} admission={admission} authoritativeDeadline={admission?.deadline} answeringAllowed={answeringAllowed} />} /></Routes>
  </MemoryRouter></QueryClientProvider>;
  const view = render(tree(true));
  return { setAllowed(allowed: boolean) { view.rerender(tree(allowed)); }, unmount() { view.unmount(); client.clear(); } };
}
async function openQuestion() {
  await screen.findByRole("heading", { name: attempt.examName, level: 2 });
  await userEvent.click(screen.getByRole("button", { name: "Next" }));
}
async function submit() {
  await userEvent.click(screen.getByRole("button", { name: "Review" }));
  await userEvent.click(screen.getByRole("button", { name: copy.exam.player.goToSubmission }));
  await userEvent.click(screen.getByRole("button", { name: copy.exam.submitConfirmYes }));
}
async function readAnswers() {
  const store = await openAnswerStorage("student", attempt.attemptId);
  try { return await store.read(); } finally { store.close(); }
}
beforeEach(() => {
  vi.clearAllMocks(); localStorage.clear(); online = true;
  vi.stubGlobal("indexedDB", new IDBFactory());
  vi.spyOn(navigator, "onLine", "get").mockImplementation(() => online);
  api.getExamSession.mockResolvedValue({ ...attempt, submission: { status: "in_progress" } });
  api.getSessionQuestions.mockResolvedValue(questions);
  api.saveAnswer.mockResolvedValue({ saved: true }); api.submitExam.mockResolvedValue(receipt);
  window.learnable = { examStarted: vi.fn(), reportCameraState: vi.fn() } as unknown as NonNullable<Window["learnable"]>;
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); delete window.learnable; });

describe("live player with durable attempt services", () => {
  it("suspension disables edits while keeping the real autosave queue and recovered selection", async () => {
    const view = mountAttempt(); await openQuestion();
    await userEvent.click(screen.getByRole("radio", { name: "ArrayList" }));
    await waitFor(async () => expect(await readAnswers()).toMatchObject([{ optionId: "server-list", synced: 1 }]));
    view.setAllowed(false);
    expect(screen.getByRole("radio", { name: "ArrayList" })).toBeChecked();
    expect(screen.getByRole("radio", { name: "HashSet" })).toBeDisabled();
    await userEvent.click(screen.getByRole("radio", { name: "HashSet" }));
    expect(await readAnswers()).toMatchObject([{ optionId: "server-list", synced: 1 }]);
    expect(api.submitExam).not.toHaveBeenCalled();
    view.unmount(); mountAttempt();
    expect(await screen.findByRole("radio", { name: "ArrayList" })).toBeChecked();
  });
  it("presents local recovery failure once through the urgent screen alert", async () => {
    vi.spyOn(indexedDB, "open").mockImplementation(() => { throw new Error("Storage unavailable"); });
    mountAttempt();
    expect(await screen.findByRole("alert")).toHaveTextContent("Unable to save or recover answers on this device");
    expect(announcements.mock.calls.some(([message]) => message === copy.announce.saveFailed)).toBe(false);
  });

  it("announces connection changes once while keeping repeated offline edits and successful saves quiet", async () => {
    mountAttempt(); await openQuestion();
    announcements.mockClear();
    act(() => { online = false; window.dispatchEvent(new Event("offline")); });
    await userEvent.click(screen.getByRole("radio", { name: "HashSet" }));
    await waitFor(async () => expect(await readAnswers()).toMatchObject([{ optionId: "server-set", synced: 0 }]));
    await userEvent.click(screen.getByRole("radio", { name: "ArrayList" }));
    await waitFor(async () => expect(await readAnswers()).toMatchObject([{ optionId: "server-list", synced: 0 }]));
    expect(announcements.mock.calls.filter(([message]) => message === copy.announce.offlineSaving)).toHaveLength(1);
    act(() => { online = true; window.dispatchEvent(new Event("online")); });
    await waitFor(async () => expect(await readAnswers()).toMatchObject([{ optionId: "server-list", synced: 1 }]));
    expect(announcements.mock.calls.filter(([message]) => message === copy.announce.connectionRestored)).toHaveLength(1);
    expect(announcements.mock.calls.some(([message]) => message === copy.announce.saved || message === copy.announce.saving)).toBe(false);
  });

  it.each([false, true])("submits the final revision and recovers the receipt on remount (protected: %s)", async protectedAttempt => {
    const admission = protectedAttempt ? signedAdmission(Date.parse(attempt.endsAt)) : undefined;
    const presentSubmission = vi.fn().mockResolvedValue({ ok: true, state: { reason: "verified-submission" } });
    if (admission) {
      Object.assign(window.learnable!, { lockdown: { presentSubmission } });
      vi.stubGlobal("fetch", vi.fn(async () => Response.json({ keyId: "test", payload: "receipt", signature: "A".repeat(86) + "==" })));
    }
    let acknowledge!: (value: { saved: true }) => void;
    api.saveAnswer.mockImplementationOnce(() => new Promise((resolve) => { acknowledge = resolve; }));
    const view = mountAttempt(admission); await openQuestion();
    await userEvent.click(screen.getByRole("radio", { name: "HashSet" }));
    await waitFor(() => expect(api.saveAnswer).toHaveBeenCalledOnce());
    await userEvent.click(screen.getByRole("radio", { name: "ArrayList" }));
    await submit();
    expect(api.submitExam).not.toHaveBeenCalled();
    if (admission) {
      const storage = createProtectedAttemptStorage("student", attempt.attemptId);
      await waitFor(async () => expect(await storage.readSubmission!()).toMatchObject({ status: "pending", postStarted: false }));
      expect(presentSubmission).not.toHaveBeenCalled();
    }
    await act(async () => acknowledge({ saved: true }));
    expect(await screen.findByRole("heading", { name: copy.announce.examSubmitted })).toHaveFocus();
    expect(api.saveAnswer.mock.calls.map((call) => call[1].optionId)).toEqual(["server-set", "server-list"]);
    expect(await readAnswers()).toMatchObject([{ optionId: "server-list", synced: 1 }]);
    expect(api.submitExam).toHaveBeenCalledOnce();
    view.unmount(); mountAttempt(admission);
    expect(await screen.findByRole("heading", { name: copy.announce.examSubmitted })).toHaveFocus();
    expect(screen.queryByRole("radio")).not.toBeInTheDocument(); expect(api.submitExam).toHaveBeenCalledOnce();
    expect(presentSubmission).toHaveBeenCalledTimes(admission ? 2 : 0);
  });

  it("emergency release during a hung save keeps the durable answer unsynced and never claims saved or submitted", async () => {
    const admission = signedAdmission(Date.parse(attempt.endsAt));
    const presentSubmission = vi.fn();
    Object.assign(window.learnable!, { lockdown: { presentSubmission } });
    api.saveAnswer.mockImplementation(() => new Promise(() => { /* The service never answers. */ }));
    const view = mountAttempt(admission); await openQuestion();
    await userEvent.click(screen.getByRole("radio", { name: "ArrayList" }));
    await waitFor(() => expect(api.saveAnswer).toHaveBeenCalledOnce());
    await waitFor(async () => expect(await readAnswers()).toMatchObject([{ optionId: "server-list", synced: 0 }]));
    announcements.mockClear();
    // Main released controls for emergency exit: the renderer only loses answering authority.
    view.setAllowed(false);
    expect(await screen.findByText("Answering suspended. Saved work and the original exam deadline are retained.")).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "HashSet" })).toBeDisabled();
    expect(screen.queryByText(copy.exam.saveStatus.saved)).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: copy.announce.examSubmitted })).not.toBeInTheDocument();
    expect(announcements.mock.calls.some(([message]) => message === copy.announce.saved || message === copy.announce.examSubmitted)).toBe(false);
    expect(await readAnswers()).toMatchObject([{ optionId: "server-list", synced: 0 }]);
    expect(await createProtectedAttemptStorage("student", attempt.attemptId).readSubmission!()).not.toMatchObject({ status: "submitted" });
    expect(api.submitExam).not.toHaveBeenCalled(); expect(presentSubmission).not.toHaveBeenCalled();
    view.unmount();
    expect(await readAnswers()).toMatchObject([{ optionId: "server-list", synced: 0 }]);
  });

  it("persists expiry before an unavailable status check can reconcile the outcome", async () => {
    api.getExamSession.mockRejectedValue(new ApiFailure({ kind: "network" }));
    mountAttempt(signedAdmission(Date.now() - 1000));
    const storage = createProtectedAttemptStorage("student", attempt.attemptId);
    await waitFor(async () => expect(await storage.readSubmission!()).toMatchObject({
      status: "pending", expired: true, postStarted: false,
    }));
    expect(api.submitExam).not.toHaveBeenCalled();
    expect(screen.queryByRole("heading", { name: copy.announce.examSubmitted })).not.toBeInTheDocument();
  });

  it("restores an offline edit, remains locked through reload, and reconciles a lost submission response", async () => {
    online = false;
    api.getExamSession.mockRejectedValue(new ApiFailure({ kind: "network" }));
    let view = mountAttempt(); await openQuestion();
    await userEvent.click(screen.getByRole("radio", { name: "ArrayList" }));
    await waitFor(async () => expect(await readAnswers()).toMatchObject([{ optionId: "server-list", synced: 0 }]));
    expect(api.saveAnswer).not.toHaveBeenCalled();
    view.unmount(); view = mountAttempt();
    expect(await screen.findByRole("radio", { name: "ArrayList" })).toBeChecked();
    expect(screen.getByRole("heading", { name: `Question 1 of 1. ${questions[0].stem}` })).toHaveFocus();
    await submit(); expect(await screen.findByRole("alert")).toHaveTextContent("Submission is pending");
    expect(api.submitExam).not.toHaveBeenCalled();
    view.unmount(); view = mountAttempt();
    await screen.findByRole("heading", { name: "Review your answers" });
    await userEvent.click(screen.getByRole("button", { name: "Question 1 Answered" }));
    expect(await screen.findByRole("radio", { name: "ArrayList" })).toBeDisabled();
    let accepted = false;
    api.getExamSession.mockImplementation(async () => ({ ...attempt, submission: accepted ? { status: "submitted", ...receipt } : { status: "in_progress" } }));
    api.submitExam.mockImplementationOnce(async () => { accepted = true; throw new ApiFailure({ kind: "network" }); });
    act(() => { online = true; window.dispatchEvent(new Event("online")); });
    await waitFor(() => expect(accepted).toBe(true));
    expect(await readAnswers()).toMatchObject([{ optionId: "server-list", synced: 1 }]);
    expect(createAttemptStorage("student", attempt.attemptId).read().submission).toMatchObject({ status: "pending", postStarted: true });

    view.unmount(); mountAttempt();
    expect(await screen.findByRole("heading", { name: copy.announce.examSubmitted })).toHaveFocus();
    expect(api.submitExam).toHaveBeenCalledOnce();
    expect(screen.queryByRole("radio")).not.toBeInTheDocument();
  });
});
