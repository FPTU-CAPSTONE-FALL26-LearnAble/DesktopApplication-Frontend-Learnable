import "fake-indexeddb/auto";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { announce } from "@/shared/a11y/announcer";
import type { AttemptSnapshot } from "@shared/domain/attempt";
import type { UserShortcut } from "@shared/contracts/userShortcuts";
import { ExamRoute } from "./ExamRoute";

vi.mock("@/shared/a11y/announcer", async original => ({ ...await original<typeof import("@/shared/a11y/announcer")>(), announce: vi.fn() }));
vi.mock("@/lib/gesture/recognizer", () => ({ startGestureRecognition: vi.fn() }));
// The monitoring heartbeat has its own tests (monitoring/heartbeat.test.ts); here it would take the fake fetch's replies.
vi.mock("./session/useMonitoringHeartbeat", () => ({ useMonitoringHeartbeat: () => {} }));
// Proctoring recording has its own tests (recording/recorder.test.ts); here it would add requests these tests count.
vi.mock("./session/useProctoringRecording", () => ({ useProctoringRecording: () => {} }));

interface Wire { name: string; response: string; status: number; request: { operationId: string; answer: { selectedOptionIds: string[] } } }
declare const __ATTEMPT_PROVIDER_CASES__: { cases: Wire[] };
const wire = (name: string) => __ATTEMPT_PROVIDER_CASES__.cases.find(c => c.name === name)!;
const data = () => JSON.parse(wire("multiple-created").response).data as AttemptSnapshot;
const ordered = (snapshot: AttemptSnapshot) => [...snapshot.questions].sort((a, b) => a.position - b.position);

const SHORTCUTS: UserShortcut[] = [
  { actionCode: "NEXT_QUESTION", keyCombination: "Alt+KeyN", isEnabled: true },
  { actionCode: "PREVIOUS_QUESTION", keyCombination: "Alt+KeyP", isEnabled: true },
  ...["A", "B", "C", "D"].map((letter, index) => ({ actionCode: `TOGGLE_OPTION_${letter}`, keyCombination: `Alt+Digit${index + 1}`, isEnabled: true })),
  { actionCode: "READ_FOCUSED_CONTENT", keyCombination: "Ctrl+Digit5", isEnabled: true },
];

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
function show(shortcuts: UserShortcut[] = SHORTCUTS) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><MemoryRouter initialEntries={[`/thi/${data().attemptId}`]}><Routes>
    <Route path="/thi/:attemptId" element={<ExamRoute candidateId="shortcut-student" shortcuts={shortcuts} />} />
  </Routes></MemoryRouter></QueryClientProvider>);
  return client;
}
/** Presses a combination where focus is, as the keyboard would. Returns false when the page took it. */
const press = (code: string, mods: { altKey?: boolean; ctrlKey?: boolean; shiftKey?: boolean } = {}) =>
  fireEvent.keyDown(document.activeElement ?? document.body, { code, key: code, ...mods });

it("moves through the paper and answers with the student's own shortcuts", async () => {
  const snapshot = data(), choose = wire("multiple-single-save");
  vi.spyOn(crypto, "randomUUID").mockReturnValueOnce(choose.request.operationId as ReturnType<typeof crypto.randomUUID>);
  const fetcher = serve(wire("multiple-created"), choose);
  const client = show();
  try {
    await screen.findByText("Answers saved");
    const singleIndex = ordered(snapshot).findIndex(q => q.questionType === "Single");
    for (let step = 0; step <= singleIndex; step++) expect(press("KeyN", { altKey: true })).toBe(false);
    expect(screen.getByRole("heading", { name: new RegExp(`^Question ${singleIndex + 1} of 2`) })).toBeInTheDocument();

    const single = ordered(snapshot)[singleIndex];
    const position = [...single.options].sort((a, b) => a.position - b.position).findIndex(o => o.optionId === choose.request.answer.selectedOptionIds[0]);
    press(`Digit${position + 1}`, { altKey: true });
    await screen.findByText("Answers saved");
    const puts = fetcher.mock.calls.filter(([, init]) => init?.method === "PUT").map(([, init]) => JSON.parse(String(init?.body)));
    expect(puts).toEqual([choose.request]);

    press("KeyP", { altKey: true });
    if (singleIndex === 0) expect(screen.queryByRole("heading", { name: /^Question \d of 2/ })).not.toBeInTheDocument();
    else expect(screen.getByRole("heading", { name: /^Question 1 of 2/ })).toBeInTheDocument();
  } finally { client.clear(); }
});

it("takes a combination from the player's built-in keys and ignores unbound ones", async () => {
  serve(wire("multiple-created"));
  const client = show();
  try {
    await screen.findByText("Answers saved");
    press("KeyN", { altKey: true });
    const heading = screen.getByRole("heading", { name: /^Question 1 of 2/ });
    await waitFor(() => expect(heading).toHaveFocus());
    vi.mocked(announce).mockClear();
    // Ctrl+5 is the student's "read", not the built-in audio replay.
    expect(press("Digit5", { ctrlKey: true })).toBe(false);
    expect(announce).toHaveBeenCalledExactlyOnceWith(expect.stringMatching(/^Question 1 of 2/));
    expect(press("KeyN", { ctrlKey: true })).toBe(true);
  } finally { client.clear(); }
});

it("does not answer or move while Options is open", async () => {
  serve(wire("multiple-created"));
  const user = userEvent.setup();
  const client = show();
  try {
    await screen.findByText("Answers saved");
    press("KeyN", { altKey: true });
    await user.click(screen.getByRole("button", { name: "Open options" }));
    vi.mocked(announce).mockClear();
    press("KeyN", { altKey: true }); press("Digit1", { altKey: true });
    await user.keyboard("{Escape}");
    expect(screen.getByRole("heading", { name: /^Question 1 of 2/ })).toBeInTheDocument();
    expect(announce).not.toHaveBeenCalledWith(expect.stringMatching(/^Selected/));
  } finally { client.clear(); }
});

it("leaves every key alone when the student has no shortcuts", async () => {
  serve(wire("multiple-created"));
  const client = show([]);
  try {
    await screen.findByText("Answers saved");
    expect(press("KeyN", { altKey: true })).toBe(true);
    expect(screen.queryByRole("heading", { name: /^Question 1 of 2/ })).not.toBeInTheDocument();
  } finally { client.clear(); }
});

it("shows and hides the student's keyboard shortcuts and gestures with F1, and pauses answering keys meanwhile", async () => {
  serve(wire("multiple-created"));
  const client = show();
  try {
    await screen.findByText("Answers saved");
    press("F1");
    const dialog = await screen.findByRole("dialog", { name: "Keyboard and gestures" });
    expect(screen.getByRole("row", { name: "Next question Alt + N" })).toBeInTheDocument();
    // The student's Ctrl+5 reads what has focus, so the built-in replay key is not listed.
    expect(screen.queryByRole("row", { name: /recording again/ })).not.toBeInTheDocument();
    expect(screen.getByRole("row", { name: "Show or hide this list F1" })).toBeInTheDocument();

    press("KeyN", { altKey: true });
    expect(screen.queryByRole("heading", { name: /^Question 1 of 2/ })).not.toBeInTheDocument();

    press("F1");
    await waitFor(() => expect(dialog).not.toBeInTheDocument());
    press("KeyN", { altKey: true });
    expect(screen.getByRole("heading", { name: /^Question 1 of 2/ })).toBeInTheDocument();
  } finally {
    client.clear();
  }
});

it("opens submit confirmation with MSG17 on Ctrl+Shift+Enter, cancels on Escape, and submits on a second press", async () => {
  const snapshot = data(), choose = wire("multiple-single-save");
  vi.spyOn(crypto, "randomUUID").mockReturnValueOnce(choose.request.operationId as ReturnType<typeof crypto.randomUUID>);
  const fetcher = vi.fn<typeof fetch>(async (url, init) => {
    if (init?.method === "PUT") return new Response(choose.response, { status: choose.status });
    if (init?.method === "POST" && String(url).includes("/submit")) {
      return new Response(JSON.stringify({
        data: {
          attemptId: snapshot.attemptId,
          status: "Submitted",
          submittedAt: "2026-12-08T10:00:00Z",
          receiptId: "rcpt-shortcut-1",
          answers: [],
        },
      }), { status: 200 });
    }
    return new Response(wire("multiple-created").response);
  });
  vi.stubGlobal("fetch", fetcher);
  const user = userEvent.setup();
  const client = show();
  try {
    await screen.findByText("Answers saved");
    const singleIndex = ordered(snapshot).findIndex(q => q.questionType === "Single");
    for (let step = 0; step <= singleIndex; step++) press("KeyN", { altKey: true });
    const single = ordered(snapshot)[singleIndex];
    const position = [...single.options].sort((a, b) => a.position - b.position).findIndex(o => o.optionId === choose.request.answer.selectedOptionIds[0]);
    press(`Digit${position + 1}`, { altKey: true });
    await screen.findByText("Answers saved");
    vi.mocked(announce).mockClear();

    const expectedMsg17 = "You answered 1 of 2 questions. Press Ctrl+Shift+Enter again to submit, or Escape to continue.";
    expect(press("Enter", { ctrlKey: true, shiftKey: true })).toBe(false);
    const dialog = await screen.findByRole("dialog", { name: "Submit this attempt?" });
    expect(dialog).toHaveTextContent(expectedMsg17);
    expect(announce).toHaveBeenCalledWith(expectedMsg17, { assertive: true });

    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Submit this attempt?" })).not.toBeInTheDocument());
    expect(fetcher.mock.calls.filter(([, init]) => init?.method === "POST")).toHaveLength(0);

    expect(press("Enter", { ctrlKey: true, shiftKey: true })).toBe(false);
    await screen.findByRole("dialog", { name: "Submit this attempt?" });
    expect(press("Enter", { ctrlKey: true, shiftKey: true })).toBe(false);
    await waitFor(() => expect(fetcher.mock.calls.some(([url, init]) => init?.method === "POST" && String(url).includes("/submit"))).toBe(true));
  } finally {
    client.clear();
  }
});
