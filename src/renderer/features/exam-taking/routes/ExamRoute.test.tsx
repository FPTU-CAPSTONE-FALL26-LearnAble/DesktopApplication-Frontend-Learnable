import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, renderHook, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ExamQuestion, PlayerAttempt } from "@shared/domain/exam";
import { vi as copy } from "@/shared/strings/vi";
import { DEFAULT_GESTURE_SETTINGS } from "@shared/domain/gestures";
import type { DeviceResult } from "@shared/domain/devices";
import { createAttemptStorage, emptyAttempt } from "../persistence/attemptStorage";
import { useA11ySettings, applyA11ySettings, a11ySettingsStore } from "@/features/a11y-profile";
import { serverClock } from "@/lib/time/serverClock";
import { LegacyAnswersNeedOwnership } from "@/lib/autosave/answerStorage";

const api = vi.hoisted(() => ({
  getExamSession: vi.fn(),
  getSessionQuestions: vi.fn(),
  saveAnswer: vi.fn(async () => ({ saved: true as const })),
  submitExam: vi.fn(async () => ({ submittedAt: "2026-10-31T03:00:00.000Z" })),
}));
vi.mock("@/api/exam", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/api/exam")>()),
  ...api,
}));

const queue = vi.hoisted(() => ({ init: vi.fn(), enqueue: vi.fn(), waitForSaved: vi.fn(), retry: vi.fn(), recoverLegacy: vi.fn() }));
// Queue durability and revision ordering are tested with IndexedDB separately.
vi.mock("@/lib/autosave/queue", () => ({
  AutosaveQueue: class {
    init = queue.init;
    enqueue = queue.enqueue;
    waitForSaved = queue.waitForSaved;
    retry = queue.retry;
    recoverLegacy = queue.recoverLegacy;
    dispose = () => {};
  },
}));

const stopGesture = vi.hoisted(() => vi.fn());
const startGestureRecognition = vi.hoisted(() => vi.fn(async (_options: unknown) => ({ stop: stopGesture })));
vi.mock("@/lib/gesture/recognizer", () => ({ startGestureRecognition }));

const { ExamRoute } = await import("./ExamRoute");
const announcements = vi.hoisted(() => vi.fn());
vi.mock("@/shared/a11y/announcer", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/shared/a11y/announcer")>()), announce: announcements,
}));

const attempt: PlayerAttempt = {
  attemptId: "sess-1",
  examName: "PRO192 — Final exam",
  durationMinutes: 90,
  endsAt: new Date(Date.now() + 90 * 60_000).toISOString(),
};

const questions: ExamQuestion[] = [
  {
    id: "q1",
    stem: "Which collection keeps insertion order?",
    options: [
      { id: "a", letter: "A", text: "HashSet" },
      { id: "b", letter: "B", text: "ArrayList" },
    ],
  },
];

const devices: DeviceResult = {
  cameraOk: true,
  gestureAvailable: true,
  audioOk: true,
  cameraDeviceId: "cam-1",
  audioOutputDeviceId: "out-1",
  gestures: DEFAULT_GESTURE_SETTINGS,
};

function renderAt(attemptId: string, knownAttempt?: PlayerAttempt, deviceResult?: DeviceResult, onExit?: () => Promise<void>) {
  // Hook giữ retry: 3 như thật; test chỉ bỏ thời gian chờ giữa các lần thử.
  const client = new QueryClient({ defaultOptions: { queries: { retryDelay: 0 } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[`/thi/${attemptId}`]}>
        <Routes>
          <Route path="/thi/:attemptId" element={<ExamRoute candidateId="candidate" candidateName="Actual student" onExit={onExit} knownAttempt={knownAttempt} deviceResult={deviceResult} />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const examStarted = vi.fn();
let stopSettings: () => void;
async function openFirstQuestion() {
  await screen.findByRole("button", { name: "1 Unattempted Multiple choice" });
  await userEvent.click(screen.getByRole("button", { name: "Next" }));
}
async function openSubmission() {
  await userEvent.click(screen.getByRole("button", { name: "Review and submit" }));
  await userEvent.click(screen.getByRole("button", { name: copy.exam.player.finishAndSubmit }));
}

beforeEach(() => {
  vi.clearAllMocks();
  api.getSessionQuestions.mockResolvedValue(questions);
  api.getExamSession.mockResolvedValue(attempt);
  queue.init.mockResolvedValue({});
  queue.enqueue.mockResolvedValue(undefined);
  queue.waitForSaved.mockResolvedValue(undefined);
  queue.retry.mockResolvedValue(undefined);
  queue.recoverLegacy.mockResolvedValue(undefined);
  localStorage.clear();
  const profile = renderHook(() => useA11ySettings((s) => s));
  act(() => profile.result.current.set({ textScale: 100, dark: false, readAloud: false }));
  profile.unmount(); stopSettings = applyA11ySettings();
  (window as unknown as { learnable: unknown }).learnable = {
    examStarted,
    reportCameraState: vi.fn(),
  };
});

afterEach(() => {
  cleanup();
  stopSettings();
  vi.restoreAllMocks(); vi.useRealTimers();
  delete (window as unknown as { learnable?: unknown }).learnable;
});

describe("ExamRoute (SCR-23)", () => {
  it("lets focused question and receipt context speak once while retaining gesture confirmation", async () => {
    renderAt("sess-1", attempt, devices);
    await waitFor(() => expect(startGestureRecognition).toHaveBeenCalledOnce());
    announcements.mockClear();
    await openFirstQuestion();
    expect(screen.getByRole("heading", { name: `Question 1 of 1. ${questions[0].stem}` })).toHaveFocus();
    expect(announcements).not.toHaveBeenCalled();
    act(() => (startGestureRecognition.mock.calls[0][0] as { onAction: (action: string, gesture: string) => void }).onAction("confirm", "test"));
    expect(announcements).toHaveBeenCalledExactlyOnceWith(copy.announce.answerSelected("A"));
    announcements.mockClear();
    await openSubmission();
    await userEvent.click(screen.getByRole("button", { name: copy.exam.submitConfirmYes }));
    expect(await screen.findByRole("heading", { name: copy.announce.examSubmitted })).toHaveFocus();
    expect(announcements).not.toHaveBeenCalled();
  });

  it("offers explicit development recovery for earlier answers and restores the selection", async () => {
    queue.init.mockRejectedValueOnce(new LegacyAnswersNeedOwnership(1)).mockResolvedValueOnce({ q1: "b" });
    renderAt("sess-1", attempt);
    expect(await screen.findByRole("alert")).toHaveTextContent("ownership verification");
    const recover = screen.getByRole("button", { name: "Recover my earlier test answers" });
    await waitFor(() => expect(recover).toBeEnabled());
    await userEvent.click(recover);
    await screen.findByRole("button", { name: "1 Answered Multiple choice" });
    await userEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(queue.recoverLegacy).toHaveBeenCalledWith([{ id: "q1", optionIds: ["a", "b"] }]);
    expect(screen.getByRole("radio", { name: "ArrayList" })).toBeChecked();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("focuses Contents after asynchronous recovery, and supports keyboard-only question entry", async () => {
    const user = userEvent.setup();
    renderAt("sess-1", attempt);
    const contents = await screen.findByRole("heading", { name: attempt.examName, level: 2 });
    await waitFor(() => expect(contents).toHaveFocus());
    act(() => screen.getByRole("button", { name: "Next" }).focus());
    await user.keyboard("{Enter}");
    expect(screen.getByRole("heading", { name: `Question 1 of 1. ${questions[0].stem}` })).toHaveFocus();
    act(() => screen.getByRole("radio", { name: "HashSet" }).focus());
    await user.keyboard("{ArrowRight}");
    await waitFor(() => expect(screen.getByRole("radio", { name: "ArrayList" })).toBeChecked());
    expect(queue.enqueue).toHaveBeenCalledTimes(1);
    await user.keyboard("{Tab}");
    expect(screen.getByRole("button", { name: copy.exam.flagQuestion })).toHaveFocus();
    // The Previous/Next navigation is no longer an empty Tab stop of its own.
    await user.keyboard("{Tab}");
    expect(screen.getByRole("button", { name: "Previous" })).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(screen.getByRole("heading", { name: attempt.examName, level: 2 })).toHaveFocus();
  });

  it("restores keyboard focus after modal cancellation and settings close", async () => {
    const user = userEvent.setup();
    renderAt("sess-1", attempt); await openFirstQuestion();
    const options = screen.getByRole("button", { name: "Open options" });
    options.focus(); await user.keyboard("{Enter}");
    await user.keyboard("{Escape}");
    await waitFor(() => expect(options).toHaveFocus());
    await user.keyboard("{Enter}");
    await user.click(screen.getByRole("button", { name: "Text size" }));
    await user.keyboard("{Escape}");
    await waitFor(() => expect(options).toHaveFocus());
    await user.keyboard("{Enter}");
    await user.click(screen.getByRole("button", { name: copy.exam.player.goToSubmission }));
    await user.keyboard("{Escape}");
    await waitFor(() => expect(options).toHaveFocus());
    expect(api.submitExam).not.toHaveBeenCalled();
  });

  it("returns to the selected filter with heading focus and preserves flags", async () => {
    const user = userEvent.setup();
    queue.init.mockResolvedValue({ q1: "b" });
    createAttemptStorage("candidate", "sess-1").write({ ...emptyAttempt(), flags: ["q1"] });
    renderAt("sess-1", attempt);
    await user.click(await screen.findByRole("tab", { name: "Flagged (1)" }));
    await user.click(screen.getByRole("button", { name: "1 Answered Multiple choice Flagged" }));
    expect(screen.getByRole("heading", { name: `Question 1 of 1. ${questions[0].stem}` })).toHaveFocus();
    // Previous on the first question opens the contents table.
    await user.click(screen.getByRole("button", { name: "Previous" }));
    expect(screen.getByRole("heading", { name: attempt.examName, level: 2 })).toHaveFocus();
    expect(screen.getByRole("tab", { name: "Flagged (1)" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("button", { name: "1 Answered Multiple choice Flagged" })).toBeInTheDocument();
  });

  it("restores a question, its stable answer ID and its review flag", async () => {
    queue.init.mockResolvedValue({ q1: "b" });
    createAttemptStorage("candidate", "sess-1").write({ ...emptyAttempt(), flags: ["q1"], navigation: { questionId: "q1", view: "question", filter: "flagged" } });
    renderAt("sess-1", attempt);
    expect(await screen.findByRole("radio", { name: "ArrayList" })).toBeChecked();
    expect(screen.getByRole("heading", { name: `Question 1 of 1. ${questions[0].stem}` })).toHaveFocus();
    expect(screen.getByRole("button", { name: copy.exam.unflagQuestion })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Reset answer" })).toBeDisabled();
  });

  it("opens submission from Options and cancels without changing the attempt", async () => {
    renderAt("sess-1", attempt); await openFirstQuestion(); const user = userEvent.setup();
    await user.click(screen.getByRole("radio", { name: "ArrayList" }));
    await user.click(screen.getByRole("button", { name: "Open options" }));
    expect(screen.queryByRole("button", { name: "Language" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: copy.exam.player.goToSubmission }));
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
    expect(screen.getByRole("dialog")).toHaveAccessibleName(copy.exam.submitConfirmTitle);
    await user.click(screen.getByRole("button", { name: copy.exam.submitConfirmNo }));
    expect(screen.getByRole("radio", { name: "ArrayList" })).toBeChecked();
    expect(api.submitExam).not.toHaveBeenCalled();
  });

  it("applies the player's contrast and text size, keeps them for the next exam and gives the app's back on leaving", async () => {
    const view = renderAt("sess-1", attempt); await screen.findByText("candidate - Actual student"); const user = userEvent.setup();
    const root = document.documentElement;
    await user.click(screen.getByRole("button", { name: "Open options" }));
    await user.click(screen.getByRole("button", { name: "Text size" }));
    await user.click(screen.getByRole("radio", { name: "175%" }));
    expect(screen.getByRole("radio", { name: "175%" })).toHaveAttribute("aria-checked", "true");
    expect(root.style.getPropertyValue("--text-scale")).toBe("1.75");
    await user.click(screen.getByRole("button", { name: copy.exam.player.backToOptions }));
    await user.click(screen.getByRole("button", { name: "Contrast" }));
    await user.click(screen.getByRole("radio", { name: copy.exam.player.contrastYellowOnBlack }));
    expect(root.dataset.contrast).toBe("yellowOnBlack");
    expect(JSON.parse(localStorage.getItem("learnable.examPlayerView")!)).toEqual({ contrast: "yellowOnBlack", textScale: 175 });
    // An unrelated app setting changing does not undo the player's text size.
    act(() => a11ySettingsStore.getState().set({ readAloud: true }));
    expect(root.style.getPropertyValue("--text-scale")).toBe("1.75");
    view.unmount();
    expect(root.dataset.contrast).toBeUndefined();
    expect(root.style.getPropertyValue("--text-scale")).toBe("");
  });

  it("starts the player's text size from the student's app text size", async () => {
    act(() => a11ySettingsStore.getState().set({ textScale: 200 }));
    renderAt("sess-1", attempt); await screen.findByText("candidate - Actual student"); const user = userEvent.setup();
    expect(document.documentElement.style.getPropertyValue("--text-scale")).toBe("1.75");
    await user.click(screen.getByRole("button", { name: "Open options" }));
    await user.click(screen.getByRole("button", { name: "Text size" }));
    expect(screen.getByRole("radio", { name: "175%" })).toHaveAttribute("aria-checked", "true");
  });

  it("hides and restores only the visible countdown", async () => {
    renderAt("sess-1", attempt); await screen.findByText("candidate - Actual student"); const user = userEvent.setup();
    expect(screen.getByText("Time remaining")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Open options" }));
    await user.click(screen.getByRole("button", { name: copy.exam.player.toggleRemainingTime }));
    expect(screen.queryByText("Time remaining")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: copy.exam.player.toggleRemainingTime }));
    expect(screen.getByText("Time remaining")).toBeInTheDocument();
  });

  it("routes gestures through Contents, Question and Review and suppresses them in overlays", async () => {
    renderAt("sess-1", attempt, devices);
    await waitFor(() => expect(startGestureRecognition).toHaveBeenCalledOnce());
    const emit = (action: string) => act(() => (startGestureRecognition.mock.calls[0][0] as { onAction: (action: string, gesture: string) => void }).onAction(action, "test"));
    emit("confirm"); expect(queue.enqueue).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Open options" }));
    emit("next"); emit("confirm"); expect(queue.enqueue).not.toHaveBeenCalled();
    await userEvent.keyboard("{Escape}");
    emit("next"); expect(screen.getByRole("heading", { name: `Question 1 of 1. ${questions[0].stem}` })).toBeInTheDocument();
    emit("confirm"); expect(queue.enqueue).toHaveBeenCalledWith("q1", "a");
    emit("next"); expect(screen.getByText(copy.exam.player.reviewBreakdown(1, 0, 0, 1))).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: copy.exam.player.finishAndSubmit }));
    emit("prev"); emit("confirm"); expect(queue.enqueue).toHaveBeenCalledTimes(1);
  });

  it("reads what has focus aloud without changing anything, even with options open", async () => {
    renderAt("sess-1", attempt, devices);
    await waitFor(() => expect(startGestureRecognition).toHaveBeenCalledOnce());
    const emit = (action: string) => act(() => (startGestureRecognition.mock.calls[0][0] as { onAction: (action: string, gesture: string) => void }).onAction(action, "test"));
    emit("next");
    const heading = screen.getByRole("heading", { name: `Question 1 of 1. ${questions[0].stem}` });
    await waitFor(() => expect(heading).toHaveFocus());
    announcements.mockClear();
    emit("read");
    expect(announcements).toHaveBeenCalledExactlyOnceWith(expect.stringContaining(questions[0].stem));
    const options = screen.getByRole("button", { name: "Open options" });
    await userEvent.click(options);
    announcements.mockClear();
    emit("read");
    expect(announcements).toHaveBeenCalledOnce();
    expect(queue.enqueue).not.toHaveBeenCalled();
  });

  it("expires with the timer hidden and closes Options before acknowledging submission", async () => {
    const now = Date.now(); const clock = vi.spyOn(serverClock, "now").mockReturnValue(now);
    const user = userEvent.setup();
    renderAt("sess-1", { ...attempt, endsAt: new Date(now + 60_000).toISOString() });
    await screen.findByText("candidate - Actual student");
    await user.click(screen.getByRole("button", { name: "Open options" }));
    await user.click(screen.getByRole("button", { name: copy.exam.player.toggleRemainingTime }));
    expect(screen.queryByText("Time remaining")).not.toBeInTheDocument();
    // Options stays open after the toggle, so expiry has to close it.
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    clock.mockReturnValue(now + 60_001);
    expect(await screen.findByRole("heading", { name: copy.announce.examSubmitted }, { timeout: 2500 })).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument(); expect(api.submitExam).toHaveBeenCalledOnce();
  });

  it("closes confirmation on expiry and keeps the attempt locked while saving", async () => {
    const now = Date.now(); const clock = vi.spyOn(serverClock, "now").mockReturnValue(now);
    let finish!: () => void;
    queue.waitForSaved.mockImplementationOnce(() => new Promise<void>((resolve) => { finish = resolve; }));
    renderAt("sess-1", { ...attempt, endsAt: new Date(now + 60_000).toISOString() });
    await screen.findByText("candidate - Actual student"); await openSubmission();
    expect(screen.getByRole("dialog")).toHaveAccessibleName(copy.exam.submitConfirmTitle);
    clock.mockReturnValue(now + 60_001);
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument(), { timeout: 2500 });
    expect(api.submitExam).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: /^Question 1, not answered/ }));
    expect(screen.getByRole("radio", { name: "ArrayList" })).toBeDisabled();
    finish(); await screen.findByRole("heading", { name: copy.announce.examSubmitted });
    expect(api.submitExam).toHaveBeenCalledOnce();
  });

  it("shows the acknowledged receipt and delegates sign-out to app composition", async () => {
    const onExit = vi.fn(async () => {});
    renderAt("sess-1", attempt, devices, onExit); await screen.findByText("candidate - Actual student");
    await openSubmission(); await userEvent.click(screen.getByRole("button", { name: copy.exam.submitConfirmYes }));
    const heading = await screen.findByRole("heading", { name: copy.announce.examSubmitted });
    expect(heading).toHaveFocus(); expect(screen.getByText(attempt.examName)).toBeInTheDocument();
    expect(document.querySelector("time")).toHaveAttribute("dateTime", "2026-10-31T03:00:00.000Z");
    await userEvent.click(screen.getByRole("button", { name: "Sign out" })); expect(onExit).toHaveBeenCalledOnce();
    expect(stopGesture).toHaveBeenCalled();
  });
  it("stops a camera recognizer that finishes starting after the attempt has unmounted", async () => {
    let finish!: (controller: { stop: typeof stopGesture }) => void;
    startGestureRecognition.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
    renderAt("sess-1", attempt, devices);
    await waitFor(() => expect(startGestureRecognition).toHaveBeenCalledOnce());
    await openSubmission(); await userEvent.click(screen.getByRole("button", { name: copy.exam.submitConfirmYes }));
    await screen.findByRole("heading", { name: copy.announce.examSubmitted });
    await act(async () => { finish({ stop: stopGesture }); });
    expect(stopGesture).toHaveBeenCalledOnce(); expect(window.learnable?.reportCameraState).not.toHaveBeenCalledWith("on");
  });

  it("waits for the final answer before posting submission", async () => {
    let finish!: () => void;
    queue.waitForSaved.mockImplementationOnce(() => new Promise<void>((resolve) => { finish = resolve; }));
    renderAt("sess-1", attempt); const user = userEvent.setup();
    await openFirstQuestion();
    await user.click(screen.getByRole("radio", { name: /ArrayList/ }));
    expect(queue.enqueue).toHaveBeenCalledWith("q1", "b");
    await openSubmission();
    await user.click(screen.getByRole("button", { name: copy.exam.submitConfirmYes }));
    expect(api.submitExam).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: copy.exam.player.finishAndSubmit })).toBeDisabled();
    finish(); await screen.findByRole("heading", { name: copy.announce.examSubmitted });
    expect(api.submitExam).toHaveBeenCalledWith("sess-1", expect.any(String));
  });

  it("keeps expiry locked and offers retry after pending saves fail", async () => {
    queue.waitForSaved.mockRejectedValue(new Error("offline"));
    renderAt("sess-1", { ...attempt, endsAt: new Date(Date.now() - 1000).toISOString() });
    expect(await screen.findByRole("alert")).toHaveTextContent("Submission is pending");
    await userEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(screen.getByRole("radio", { name: /ArrayList/ })).toBeDisabled();
    expect(api.submitExam).not.toHaveBeenCalled();
    queue.waitForSaved.mockResolvedValue(undefined);
    await userEvent.click(screen.getByRole("button", { name: copy.common.retry }));
    await screen.findByRole("heading", { name: copy.announce.examSubmitted });
  });

  it("shows local recovery failures instead of loading forever", async () => {
    queue.init.mockRejectedValueOnce(new Error("IndexedDB blocked")); renderAt("sess-1", attempt);
    expect(await screen.findByRole("alert")).toHaveTextContent("Unable to save or recover answers");
    expect(screen.getByRole("alert")).toHaveTextContent("Reason: IndexedDB blocked");
    await userEvent.click(screen.getByRole("button", { name: copy.common.retry }));
    expect(await screen.findByRole("button", { name: "1 Unattempted Multiple choice" })).toBeInTheDocument();
  });

  it("recovers an authoritative submitted attempt without rendering editable answers", async () => {
    api.getExamSession.mockResolvedValue({ ...attempt, submission: { status: "submitted", submittedAt: "2026-10-31T03:00:00.000Z" } });
    renderAt("sess-1", attempt);
    await screen.findByRole("heading", { name: copy.announce.examSubmitted });
    expect(screen.queryByRole("radio")).not.toBeInTheDocument(); expect(api.submitExam).not.toHaveBeenCalled();
  });

  it("opens on Contents after Start with the real candidate and no consent step", async () => {
    renderAt("sess-1", attempt);
    expect(await screen.findByRole("button", { name: "1 Unattempted Multiple choice" })).toBeInTheDocument();
    expect(screen.getByText("candidate - Actual student")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Start over/ })).not.toBeInTheDocument();
    expect(screen.queryByText(copy.exam.proctoring.consentTitle)).toBeNull();
    expect(api.getExamSession).toHaveBeenCalledWith("sess-1");
    expect(examStarted).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("heading", { name: attempt.examName, level: 2 })).toHaveAccessibleDescription("Exam duration: 90 minutes.");
  });

  it("reloads the attempt from the server when only its id is known (UC-18)", async () => {
    api.getExamSession.mockResolvedValue(attempt);
    renderAt("sess-1");
    expect(await screen.findByRole("button", { name: "1 Unattempted Multiple choice" })).toBeInTheDocument();
    expect(api.getExamSession).toHaveBeenCalledWith("sess-1");
  });

  it("offers a retry when the attempt cannot be loaded", async () => {
    api.getExamSession.mockRejectedValue(new Error("offline"));
    renderAt("sess-1");
    expect(await screen.findByRole("button", { name: copy.common.retry })).toBeInTheDocument();
  });

  it("turns hand gestures on with the checked camera when TD-04 found them", async () => {
    renderAt("sess-1", attempt, devices);
    await waitFor(() => expect(startGestureRecognition).toHaveBeenCalledTimes(1));
    expect(startGestureRecognition).toHaveBeenCalledWith(
      expect.objectContaining({ deviceId: "cam-1" }),
    );
  });

  it("keeps gesture use, camera on and off and window focus changes off the network", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("no network in this test"));
    const view = renderAt("sess-1", attempt, devices);
    await waitFor(() => expect(window.learnable?.reportCameraState).toHaveBeenCalledWith("on"));
    act(() => (startGestureRecognition.mock.calls[0][0] as { onAction: (action: string, gesture: string) => void }).onAction("next", "test"));
    act(() => { window.dispatchEvent(new Event("blur")); window.dispatchEvent(new Event("focus")); });
    view.unmount();
    expect(window.learnable?.reportCameraState).toHaveBeenLastCalledWith("off");
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("follows the university's gesture settings, selecting the option a remapped gesture names", async () => {
    const gestures = { ...DEFAULT_GESTURE_SETTINGS, minScore: 0.9, holdMs: 400, bindings: { OPEN_PALM: "optionB" as const } };
    renderAt("sess-1", attempt, { ...devices, gestures });
    await waitFor(() => expect(startGestureRecognition).toHaveBeenCalledWith(expect.objectContaining({ settings: gestures })));
    await openFirstQuestion();
    announcements.mockClear();
    act(() => (startGestureRecognition.mock.calls[0][0] as { onAction: (action: string, gesture: string) => void }).onAction("optionB", "OPEN_PALM"));
    expect(announcements).toHaveBeenCalledExactlyOnceWith(copy.announce.answerSelected("B"));
    // A question without a third option ignores a gesture that names one.
    announcements.mockClear();
    act(() => (startGestureRecognition.mock.calls[0][0] as { onAction: (action: string, gesture: string) => void }).onAction("optionC", "OPEN_PALM"));
    expect(announcements).not.toHaveBeenCalled();
  });

  it("does not offer gesture input when the university disabled it, leaving the keyboard", async () => {
    renderAt("sess-1", attempt, { ...devices, gestureAvailable: false, gestures: { ...DEFAULT_GESTURE_SETTINGS, enabled: false } });
    await screen.findByRole("button", { name: "1 Unattempted Multiple choice" });
    expect(screen.queryByRole("button", { name: "Gesture input" })).not.toBeInTheDocument();
    expect(screen.getByText(`${copy.exam.gesture.modeLabel}: ${copy.exam.gesture.keyboard}`)).toBeInTheDocument();
    expect(startGestureRecognition).not.toHaveBeenCalled();
  });

  it("stays on the keyboard when the student continued without a camera", async () => {
    renderAt("sess-1", attempt, { ...devices, cameraOk: false, gestureAvailable: false, cameraDeviceId: null });
    await screen.findByRole("button", { name: "1 Unattempted Multiple choice" });
    expect(startGestureRecognition).not.toHaveBeenCalled();
  });
});
