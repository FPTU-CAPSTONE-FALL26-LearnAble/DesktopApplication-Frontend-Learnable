import "fake-indexeddb/auto";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { announce } from "@/shared/a11y/announcer";
import type { AttemptSnapshot } from "@shared/domain/attempt";
import type { DeviceResult } from "@shared/domain/devices";
import { DEFAULT_GESTURE_SETTINGS } from "@shared/domain/gestures";
import { ExamRoute } from "./ExamRoute";

vi.mock("@/shared/a11y/announcer", async original => ({ ...await original<typeof import("@/shared/a11y/announcer")>(), announce: vi.fn() }));
// The monitoring heartbeat has its own tests (monitoring/heartbeat.test.ts); here it would take the fake fetch's replies.
vi.mock("./session/useMonitoringHeartbeat", () => ({ useMonitoringHeartbeat: () => {} }));
// Proctoring recording has its own tests (recording/recorder.test.ts); here it would add requests these tests count.
vi.mock("./session/useProctoringRecording", () => ({ useProctoringRecording: () => {} }));
const stopGesture = vi.hoisted(() => vi.fn());
const startGestureRecognition = vi.hoisted(() => vi.fn(async (_options: unknown) => ({ stop: stopGesture })));
vi.mock("@/lib/gesture/recognizer", () => ({ startGestureRecognition }));

interface Wire { name: string; response: string; status: number; request: { operationId: string; answer: { selectedOptionIds: string[] } } }
declare const __ATTEMPT_PROVIDER_CASES__: { cases: Wire[] };
const wire = (name: string) => __ATTEMPT_PROVIDER_CASES__.cases.find(c => c.name === name)!;
const data = () => JSON.parse(wire("multiple-created").response).data as AttemptSnapshot;
const ordered = (snapshot: AttemptSnapshot) => [...snapshot.questions].sort((a, b) => a.position - b.position);
/** The option gesture ("optionA"…) for an option's displayed position. */
const optionAction = (snapshot: AttemptSnapshot, optionId: string) => {
  const question = snapshot.questions.find(q => q.options.some(o => o.optionId === optionId))!;
  const index = [...question.options].sort((a, b) => a.position - b.position).findIndex(o => o.optionId === optionId);
  return `option${"ABCD"[index]}`;
};

const settings = { ...DEFAULT_GESTURE_SETTINGS, holdMs: 0, cooldownMs: 0 };
const devices: DeviceResult = { cameraOk: true, gestureAvailable: true, gestures: settings, audioOk: true, cameraDeviceId: "cam-1", audioOutputDeviceId: null };

beforeEach(() => {
  window.learnable = { examStarted: vi.fn(), reportCameraState: vi.fn() } as unknown as NonNullable<Window["learnable"]>;
});
afterEach(() => { cleanup(); localStorage.clear(); vi.clearAllMocks(); vi.restoreAllMocks(); vi.unstubAllGlobals(); delete window.learnable; });

function serve(snapshot: Wire, ...puts: Wire[]) {
  const fetcher = vi.fn<typeof fetch>(async (_url, init) => {
    if (init?.method === "PUT") {
      const next = puts.shift();
      if (!next) throw new Error("unexpected save");
      return new Response(next.response, { status: next.status });
    }
    return new Response(snapshot.response);
  });
  vi.stubGlobal("fetch", fetcher);
  return fetcher;
}
function operations(...saves: Wire[]) {
  const ids = vi.spyOn(crypto, "randomUUID");
  for (const save of saves) ids.mockReturnValueOnce(save.request.operationId as ReturnType<typeof crypto.randomUUID>);
}
function show(deviceResult: DeviceResult | null = devices) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const view = render(<QueryClientProvider client={client}><MemoryRouter initialEntries={[`/thi/${data().attemptId}`]}><Routes>
    <Route path="/thi/:attemptId" element={<ExamRoute candidateId="gesture-student" deviceResult={deviceResult} />} />
  </Routes></MemoryRouter></QueryClientProvider>);
  return { ...view, client };
}
const emit = (action: string) => act(() => (startGestureRecognition.mock.calls[0][0] as { onAction: (action: string, gesture: string) => void }).onAction(action, "test"));

it("starts the checked camera with the configured settings and answers a mixed paper by gesture", async () => {
  const snapshot = data(), choose = wire("multiple-single-save"), first = wire("multiple-save"), more = wire("multiple-save-more");
  // The exam service shuffles question order, so the paper is answered in its own order.
  const singleFirst = ordered(snapshot)[0].questionType === "Single";
  const saves = singleFirst ? [choose, first, more] : [first, more, choose];
  operations(...saves);
  const fetcher = serve(wire("multiple-created"), ...saves);
  const { client } = show();
  try {
    await screen.findByText("Answers saved");
    await waitFor(() => expect(startGestureRecognition).toHaveBeenCalledOnce());
    expect(startGestureRecognition.mock.calls[0][0]).toMatchObject({ deviceId: "cam-1", settings });
    expect(window.learnable?.reportCameraState).toHaveBeenCalledWith("on");

    // Single choice: the gesture selects that option.
    const answerSingle = async () => {
      emit(optionAction(snapshot, choose.request.answer.selectedOptionIds[0]));
      await screen.findByText("Answers saved");
    };
    // Multiple response: option gestures toggle, and the count is spoken.
    const answerMultiple = async () => {
      emit(optionAction(snapshot, first.request.answer.selectedOptionIds[0]));
      expect(announce).toHaveBeenLastCalledWith(expect.stringMatching(/^Selected [A-Z], 1 option selected$/));
      await screen.findByText("Answers saved");
      const added = more.request.answer.selectedOptionIds.find(id => id !== first.request.answer.selectedOptionIds[0])!;
      emit(optionAction(snapshot, added));
      expect(announce).toHaveBeenLastCalledWith(expect.stringMatching(/^Selected [A-Z], 2 options selected$/));
      await screen.findByText("Answers saved");
    };
    // Contents → question 1 → question 2.
    for (const [index, question] of ordered(snapshot).entries()) {
      emit("next");
      expect(screen.getByRole("heading", { name: new RegExp(`^Question ${index + 1} of 2`) })).toBeInTheDocument();
      await (question.questionType === "Single" ? answerSingle() : answerMultiple());
    }

    const puts = fetcher.mock.calls.filter(([, init]) => init?.method === "PUT").map(([, init]) => JSON.parse(String(init?.body)));
    expect(puts).toEqual(saves.map(save => save.request));

    // Past the last question is Review; back again returns to it.
    emit("next");
    expect(screen.queryByRole("heading", { name: /^Question 2 of 2/ })).not.toBeInTheDocument();
    emit("prev");
    expect(screen.getByRole("heading", { name: /^Question 2 of 2/ })).toBeInTheDocument();
    expect(ordered(snapshot)).toHaveLength(2);
  } finally { client.clear(); }
});

it("ignores editing gestures while Options is open but still reads, and turns the camera off when it leaves", async () => {
  serve(wire("multiple-created"));
  const user = userEvent.setup();
  const { client, unmount } = show();
  try {
    await screen.findByText("Answers saved");
    await waitFor(() => expect(startGestureRecognition).toHaveBeenCalledOnce());
    emit("next");
    const heading = screen.getByRole("heading", { name: /^Question 1 of 2/ });
    await waitFor(() => expect(heading).toHaveFocus());
    vi.mocked(announce).mockClear();
    emit("read");
    expect(announce).toHaveBeenCalledExactlyOnceWith(expect.stringMatching(/^Question 1 of 2/));

    await user.click(screen.getByRole("button", { name: "Open options" }));
    vi.mocked(announce).mockClear();
    emit("next"); emit("optionA");
    await user.keyboard("{Escape}");
    expect(screen.getByRole("heading", { name: /^Question 1 of 2/ })).toBeInTheDocument();
    expect(announce).not.toHaveBeenCalledWith(expect.stringMatching(/^Selected/));
  } finally { client.clear(); }
  unmount();
  expect(stopGesture).toHaveBeenCalled();
  expect(window.learnable?.reportCameraState).toHaveBeenLastCalledWith("off");
});

it("does not start the camera without a passed device check", async () => {
  serve(wire("multiple-created"));
  const { client } = show(null);
  try {
    await screen.findByText("Answers saved");
    expect(startGestureRecognition).not.toHaveBeenCalled();
    expect(screen.queryByRole("complementary", { name: "Hand gesture camera" })).toBeNull();
    expect(screen.getByRole("switch", { name: "Gesture input" })).not.toHaveAttribute("aria-keyshortcuts");
  } finally { client.clear(); }
});

it("shows the collapsible webcam window only while hand gestures are active", async () => {
  serve(wire("multiple-created"));
  const user = userEvent.setup();
  const { client } = show();
  try {
    await screen.findByText("Answers saved");
    await waitFor(() => expect(startGestureRecognition).toHaveBeenCalledOnce());

    expect(screen.getByRole("complementary", { name: "Hand gesture camera" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Hide camera preview" }));
    expect(screen.getByRole("button", { name: "Show camera preview" })).toBeInTheDocument();

    // Switching back to keyboard turns gestures off and hides the webcam window.
    const gestureSwitch = screen.getByRole("switch", { name: "Gesture input" });
    expect(gestureSwitch).toHaveAttribute("aria-checked", "true");
    expect(gestureSwitch).toHaveAttribute("aria-keyshortcuts", "Alt+G");
    await user.click(gestureSwitch);
    expect(screen.queryByRole("complementary", { name: "Hand gesture camera" })).toBeNull();
  } finally { client.clear(); }
});
