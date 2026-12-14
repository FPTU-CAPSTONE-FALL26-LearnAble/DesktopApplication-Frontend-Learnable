import "fake-indexeddb/auto";
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { announce } from "@/shared/a11y/announcer";
import { ExamRoute } from "./ExamRoute";

vi.mock("@/shared/a11y/announcer", async original => ({ ...await original<typeof import("@/shared/a11y/announcer")>(), announce: vi.fn() }));
// The monitoring heartbeat has its own tests (monitoring/heartbeat.test.ts); here it would take the fake fetch's replies.
vi.mock("./session/useMonitoringHeartbeat", () => ({ useMonitoringHeartbeat: () => {} }));
// Proctoring recording has its own tests (recording/recorder.test.ts); here it would add requests these tests count.
vi.mock("./session/useProctoringRecording", () => ({ useProctoringRecording: () => {} }));
declare const __ATTEMPT_PROVIDER_CASES__: { cases: { name: string; response: string; request: { operationId: string; answer: { selectedOptionIds: string[] } } }[] };
const wire = (name: string) => __ATTEMPT_PROVIDER_CASES__.cases.find(c => c.name === name)!;
afterEach(() => { cleanup(); localStorage.clear(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

it("clears a saved single-choice answer from the keyboard, announces it, saves it and counts the question unanswered", async () => {
  const created = wire("clear-created"), save = wire("clear-save"), clear = wire("clear-save-empty");
  const data = JSON.parse(created.response).data;
  vi.spyOn(crypto, "randomUUID").mockReturnValueOnce(save.request.operationId as ReturnType<typeof crypto.randomUUID>)
    .mockReturnValueOnce(clear.request.operationId as ReturnType<typeof crypto.randomUUID>);
  const saves = [save.response, clear.response];
  const fetcher = vi.fn<typeof fetch>(async (_url, init) => new Response(init?.method === "PUT" ? saves.shift() : created.response));
  vi.stubGlobal("fetch", fetcher);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const user = userEvent.setup();
  try {
    render(<QueryClientProvider client={client}><MemoryRouter initialEntries={[`/thi/${data.attemptId}`]}><Routes>
      <Route path="/thi/:attemptId" element={<ExamRoute candidateId="clear-ui" />} />
    </Routes></MemoryRouter></QueryClientProvider>);
    await screen.findByText("Answers saved");
    await user.click(screen.getByRole("button", { name: "Next" }));
    const option = data.questions[0].options.find((o: { optionId: string }) => o.optionId === save.request.answer.selectedOptionIds[0]);
    await user.click(screen.getByRole("radio", { name: option.content }));
    await screen.findByText("Answers saved");
    const reset = screen.getByRole("button", { name: "Reset answer" });
    reset.focus();
    await user.keyboard("{Enter}");
    expect(announce).toHaveBeenCalledWith("Selection cleared");
    expect(screen.getByRole("radio", { name: option.content })).not.toBeChecked();
    await screen.findByText("Answers saved");
    const puts = fetcher.mock.calls.filter(([, init]) => init?.method === "PUT");
    expect(puts).toHaveLength(2);
    expect(JSON.parse(String(puts[1][1]?.body))).toEqual(clear.request);
    expect(screen.getByRole("button", { name: "Reset answer" })).toBeDisabled();
    expect(screen.getByRole("button", { name: /^Question 1, not answered/ })).toBeInTheDocument();
  } finally { client.clear(); }
});
