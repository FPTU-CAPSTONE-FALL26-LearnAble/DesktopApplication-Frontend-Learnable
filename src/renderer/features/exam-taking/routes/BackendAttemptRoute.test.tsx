import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { openScheduleAttempt } from "@/api/attempt";
import { ExamRoute } from "./ExamRoute";
import userEvent from "@testing-library/user-event";

declare const __ATTEMPT_PROVIDER_CASES__: { cases: { name: string; response: string }[] };
const cases = __ATTEMPT_PROVIDER_CASES__.cases;
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it.each([
  ["created", /unsupported paper.*Multiple, Essay/i],
  ["single-created", /answer editing is unavailable/i],
  ["finalized", /attempt submitted/i],
])("shows the provider %s outcome without mounting provisional saves or submission", async (name, message) => {
  const wire = cases.find(c => c.name === name)!;
  const data = JSON.parse(wire.response).data;
  const fetcher = vi.fn(async () => new Response(wire.response));
  vi.stubGlobal("fetch", fetcher);
  const session = await openScheduleAttempt(data.examScheduleId, { recoverFirst: true });
  fetcher.mockClear();
  const storage = vi.spyOn(Storage.prototype, "setItem");
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  try {
    render(<QueryClientProvider client={client}><MemoryRouter initialEntries={[`/thi/${data.attemptId}`]}><Routes>
      <Route path="/thi/:sessionId" element={<ExamRoute knownSession={session} candidateId="student" />} />
    </Routes></MemoryRouter></QueryClientProvider>);
    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(screen.getByText(data.attemptId)).toBeInTheDocument();
    expect(screen.getByText(data.deadlineAt, { selector: "time" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /submit|nộp bài/i })).not.toBeInTheDocument();
    expect(fetcher).not.toHaveBeenCalled();
    expect(storage).not.toHaveBeenCalled();
  } finally { storage.mockRestore(); client.clear(); }
});

it("loads a recovered Single paper with its exact question and option identities and keeps answers disabled", async () => {
  const wire = cases.find(c => c.name === "single-resumed")!;
  const data = JSON.parse(wire.response).data;
  const fetcher = vi.fn(async (_url: string) => new Response(wire.response));
  vi.stubGlobal("fetch", fetcher);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  try {
    render(<QueryClientProvider client={client}><MemoryRouter initialEntries={[`/thi/${data.attemptId}`]}><Routes>
      <Route path="/thi/:sessionId" element={<ExamRoute backendAttempt candidateId="student" authoritativeDeadline={Date.parse(data.deadlineAt)} />} />
    </Routes></MemoryRouter></QueryClientProvider>);
    await screen.findByText(/answer editing is unavailable/i);
    await userEvent.click(screen.getByRole("button", { name: "Next" }));
    const selectedId = data.answers[0].answer.selectedOptionIds[0];
    const selected = data.questions[0].options.find((o: { optionId: string }) => o.optionId === selectedId);
    expect(screen.getByRole("radio", { name: selected.content })).toBeChecked();
    for (const option of screen.getAllByRole("radio")) expect(option).toBeDisabled();
    expect(fetcher.mock.calls.map(([url]) => url)).toEqual([`/api/v1/exam-attempts/${data.attemptId}`]);
  } finally { client.clear(); }
});

it("rejects a malformed snapshot on recovery without falling through to legacy questions or writes", async () => {
  const wire = cases.find(c => c.name === "created")!;
  const envelope = JSON.parse(wire.response);
  envelope.data.questions[0].questionType = "Unknown";
  const fetcher = vi.fn(async () => new Response(JSON.stringify(envelope)));
  vi.stubGlobal("fetch", fetcher);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  try {
    render(<QueryClientProvider client={client}><MemoryRouter initialEntries={[`/thi/${envelope.data.attemptId}`]}><Routes>
      <Route path="/thi/:sessionId" element={<ExamRoute backendAttempt candidateId="student" />} />
    </Routes></MemoryRouter></QueryClientProvider>);
    expect(await screen.findByRole("alert")).toHaveTextContent("Unable to load a valid exam attempt");
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("radio")).not.toBeInTheDocument();
  } finally { client.clear(); }
});
