import { IDBFactory } from "fake-indexeddb";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router";
import type { ExamQuestion, ExamSession } from "@shared/domain/exam";
import { ApiFailure } from "@/api/client";
import { openAnswerStorage } from "@/lib/autosave/answerStorage";
import { vi as copy } from "@/shared/strings/vi";
import { createAttemptStorage } from "../persistence/attemptStorage";
import { ExamRoute } from "./ExamRoute";

// Keep the production queue, hooks, controller and IndexedDB transactions together.
// Only HTTP and the physical gesture recognizer are replaced at the outer boundary.
const api = vi.hoisted(() => ({ getExamSession: vi.fn(), getSessionQuestions: vi.fn(), saveAnswer: vi.fn(), submitExam: vi.fn() }));
vi.mock("@/api/exam", () => api);
vi.mock("@/api/proctoring", () => ({ logProctoringEvent: vi.fn(async () => ({ logged: true })) }));
vi.mock("@/lib/gesture/recognizer", () => ({ startGestureRecognition: vi.fn() }));
const session: ExamSession = { sessionId: "integrated", examName: "Integration exam", durationMinutes: 60, endsAt: new Date(Date.now() + 60 * 60_000).toISOString() };
const questions: ExamQuestion[] = [{ id: "q1", stem: "Choose a collection", options: [
  { id: "server-set", letter: "A", text: "HashSet" }, { id: "server-list", letter: "B", text: "ArrayList" },
] }];
const receipt = { submittedAt: "2026-10-31T03:00:00.000Z" };
let online: boolean;
function mountAttempt() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const view = render(<QueryClientProvider client={client}><MemoryRouter initialEntries={["/thi/integrated"]}>
    <Routes><Route path="/thi/:sessionId" element={<ExamRoute candidateId="student" candidateName="Integration student" knownSession={session} />} /></Routes>
  </MemoryRouter></QueryClientProvider>);
  return { unmount() { view.unmount(); client.clear(); } };
}
async function openQuestion() {
  await screen.findByRole("heading", { name: session.examName, level: 2 });
  await userEvent.click(screen.getByRole("button", { name: "Next" }));
}
async function submit() {
  await userEvent.click(screen.getByRole("button", { name: "Review" }));
  await userEvent.click(screen.getByRole("button", { name: copy.exam.player.goToSubmission }));
  await userEvent.click(screen.getByRole("button", { name: copy.exam.submitConfirmYes }));
}
async function readAnswers() {
  const store = await openAnswerStorage("student", session.sessionId);
  try { return await store.read(); } finally { store.close(); }
}
beforeEach(() => {
  vi.clearAllMocks(); localStorage.clear(); online = true;
  vi.stubGlobal("indexedDB", new IDBFactory());
  vi.spyOn(navigator, "onLine", "get").mockImplementation(() => online);
  api.getExamSession.mockResolvedValue({ ...session, submission: { status: "in_progress" } });
  api.getSessionQuestions.mockResolvedValue(questions);
  api.saveAnswer.mockResolvedValue({ saved: true }); api.submitExam.mockResolvedValue(receipt);
  window.learnable = { examStarted: vi.fn(), examSubmitted: vi.fn(), reportCameraState: vi.fn() } as unknown as NonNullable<Window["learnable"]>;
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); delete window.learnable; });

describe("live player with durable attempt services", () => {
  it("submits the final revision after an older in-flight save and recovers the receipt on remount", async () => {
    let acknowledge!: (value: { saved: true }) => void;
    api.saveAnswer.mockImplementationOnce(() => new Promise((resolve) => { acknowledge = resolve; }));
    const view = mountAttempt(); await openQuestion();
    await userEvent.click(screen.getByRole("radio", { name: "HashSet" }));
    await waitFor(() => expect(api.saveAnswer).toHaveBeenCalledOnce());
    await userEvent.click(screen.getByRole("radio", { name: "ArrayList" }));
    await submit();
    expect(api.submitExam).not.toHaveBeenCalled(); expect(window.learnable?.examSubmitted).not.toHaveBeenCalled();
    await act(async () => acknowledge({ saved: true }));
    expect(await screen.findByRole("heading", { name: copy.announce.examSubmitted })).toHaveFocus();
    expect(api.saveAnswer.mock.calls.map((call) => call[1].optionId)).toEqual(["server-set", "server-list"]);
    expect(await readAnswers()).toMatchObject([{ optionId: "server-list", synced: 1 }]);
    expect(api.submitExam).toHaveBeenCalledOnce();
    view.unmount(); mountAttempt();
    expect(await screen.findByRole("heading", { name: copy.announce.examSubmitted })).toHaveFocus();
    expect(screen.queryByRole("radio")).not.toBeInTheDocument(); expect(api.submitExam).toHaveBeenCalledOnce();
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
    expect(screen.getByRole("heading", { name: questions[0].stem })).toHaveFocus();
    await submit(); expect(await screen.findByRole("alert")).toHaveTextContent("Submission is pending");
    expect(api.submitExam).not.toHaveBeenCalled();
    view.unmount(); view = mountAttempt();
    await screen.findByRole("heading", { name: "Review your answers" });
    await userEvent.click(screen.getByRole("button", { name: "Question 1 Answered" }));
    expect(await screen.findByRole("radio", { name: "ArrayList" })).toBeDisabled();
    let accepted = false;
    api.getExamSession.mockImplementation(async () => ({ ...session, submission: accepted ? { status: "submitted", ...receipt } : { status: "in_progress" } }));
    api.submitExam.mockImplementationOnce(async () => { accepted = true; throw new ApiFailure({ kind: "network" }); });
    act(() => { online = true; window.dispatchEvent(new Event("online")); });
    await waitFor(() => expect(accepted).toBe(true));
    expect(await readAnswers()).toMatchObject([{ optionId: "server-list", synced: 1 }]);
    expect(createAttemptStorage("student", session.sessionId).read().submission).toMatchObject({ status: "pending", postStarted: true });
    expect(window.learnable?.examSubmitted).not.toHaveBeenCalled();
    view.unmount(); mountAttempt();
    expect(await screen.findByRole("heading", { name: copy.announce.examSubmitted })).toHaveFocus();
    expect(api.submitExam).toHaveBeenCalledOnce(); expect(window.learnable?.examSubmitted).toHaveBeenCalledOnce();
    expect(screen.queryByRole("radio")).not.toBeInTheDocument();
  });
});
