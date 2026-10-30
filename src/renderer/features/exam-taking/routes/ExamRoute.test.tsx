import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ExamQuestion, ExamSession } from "@shared/domain/exam";
import { vi as copy } from "@/shared/strings/vi";
import type { DeviceResult } from "@shared/domain/devices";

const api = vi.hoisted(() => ({
  getExamSession: vi.fn(),
  getSessionQuestions: vi.fn(),
  saveAnswer: vi.fn(async () => ({ saved: true as const })),
  submitExam: vi.fn(async () => ({ submittedAt: "x" })),
}));
vi.mock("@/api/exam", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/api/exam")>()),
  ...api,
}));
vi.mock("@/api/proctoring", () => ({ logProctoringEvent: vi.fn(async () => ({ logged: true })) }));
vi.mock("@/api/gesture", () => ({ logGestureEvent: vi.fn(async () => ({ logged: true })) }));

// jsdom không có IndexedDB: hàng đợi lưu giả, rehydrate rỗng ngay.
vi.mock("@/lib/autosave/queue", () => ({
  AutosaveQueue: class {
    init = async () => ({});
    enqueue = () => {};
    dispose = () => {};
  },
}));

const startGestureRecognition = vi.hoisted(() => vi.fn(async () => ({ stop: () => {} })));
vi.mock("@/lib/gesture/recognizer", () => ({ startGestureRecognition }));

const { ExamRoute } = await import("./ExamRoute");

const session: ExamSession = {
  sessionId: "sess-1",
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
};

function renderAt(sessionId: string, knownSession?: ExamSession, deviceResult?: DeviceResult) {
  // Hook giữ retry: 3 như thật; test chỉ bỏ thời gian chờ giữa các lần thử.
  const client = new QueryClient({ defaultOptions: { queries: { retryDelay: 0 } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[`/thi/${sessionId}`]}>
        <Routes>
          <Route path="/thi/:sessionId" element={<ExamRoute knownSession={knownSession} deviceResult={deviceResult} />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const examStarted = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  api.getSessionQuestions.mockResolvedValue(questions);
  (window as unknown as { learnable: unknown }).learnable = {
    examStarted,
    examSubmitted: vi.fn(),
    reportCameraState: vi.fn(),
  };
});

afterEach(() => {
  cleanup();
  delete (window as unknown as { learnable?: unknown }).learnable;
});

describe("ExamRoute (SCR-23)", () => {
  it("opens straight on the questions after Start — no consent step (BR-06)", async () => {
    renderAt("sess-1", session);
    expect(await screen.findByText(questions[0].stem)).toBeInTheDocument();
    expect(screen.queryByText(copy.exam.proctoring.consentTitle)).toBeNull();
    expect(api.getExamSession).not.toHaveBeenCalled();
    expect(examStarted).toHaveBeenCalledTimes(1);
  });

  it("reloads the session from the server when only its id is known (UC-18)", async () => {
    api.getExamSession.mockResolvedValue(session);
    renderAt("sess-1");
    expect(await screen.findByText(questions[0].stem)).toBeInTheDocument();
    expect(api.getExamSession).toHaveBeenCalledWith("sess-1");
  });

  it("offers a retry when the session cannot be loaded", async () => {
    api.getExamSession.mockRejectedValue(new Error("offline"));
    renderAt("sess-1");
    expect(await screen.findByRole("button", { name: copy.common.retry })).toBeInTheDocument();
  });

  it("turns hand gestures on with the checked camera when TD-04 found them", async () => {
    renderAt("sess-1", session, devices);
    await waitFor(() => expect(startGestureRecognition).toHaveBeenCalledTimes(1));
    expect(startGestureRecognition).toHaveBeenCalledWith(
      expect.objectContaining({ deviceId: "cam-1" }),
    );
  });

  it("stays on the keyboard when the student continued without a camera", async () => {
    renderAt("sess-1", session, { ...devices, cameraOk: false, gestureAvailable: false, cameraDeviceId: null });
    await screen.findByText(questions[0].stem);
    expect(startGestureRecognition).not.toHaveBeenCalled();
  });
});
