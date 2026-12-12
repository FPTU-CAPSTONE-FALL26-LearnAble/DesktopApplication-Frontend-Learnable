import "fake-indexeddb/auto";
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import userEvent from "@testing-library/user-event";
import type { SelectionAnswer, SubmissionRequest } from "@shared/domain/attempt";
import { serverClock } from "@/lib/time/serverClock";
import { cues } from "@/lib/audio/cues";
import { ExamRoute } from "./ExamRoute";

vi.mock("./session/useActivityLog", () => ({ useActivityLog: () => ({ record() {}, end() {} }) }));
vi.mock("./session/useMonitoringHeartbeat", () => ({ useMonitoringHeartbeat: () => {} }));
vi.mock("./session/useProctoringRecording", () => ({ useProctoringRecording: () => {} }));
declare const __ATTEMPT_PROVIDER_CASES__: { cases: { name: string; response: string; request: SubmissionRequest<SelectionAnswer> }[] };
const cases = __ATTEMPT_PROVIDER_CASES__.cases;
const clients: QueryClient[] = [];
afterEach(() => {
  cleanup(); for (const client of clients.splice(0)) client.clear();
  localStorage.clear(); vi.restoreAllMocks(); vi.unstubAllGlobals();
});

function openExam(candidateId: string) {
  const start = cases.find(c => c.name === "submission-start")!;
  const accepted = cases.find(c => c.name === "submission-accepted")!;
  const data = JSON.parse(start.response).data;
  serverClock.sync(data.serverNow, Date.now(), Date.now());
  vi.spyOn(crypto, "randomUUID").mockReturnValue(accepted.request.operationId as ReturnType<typeof crypto.randomUUID>);
  const acceptedPayload = JSON.parse(accepted.response);
  acceptedPayload.data.finalAnswerResults = [];
  vi.stubGlobal("fetch", vi.fn<typeof fetch>(async (url) =>
    new Response(String(url).endsWith("/submit") ? JSON.stringify(acceptedPayload) : start.response)));
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  clients.push(client);
  render(<QueryClientProvider client={client}><MemoryRouter initialEntries={[`/thi/${data.attemptId}`]}><Routes>
    <Route path="/thi/:attemptId" element={<ExamRoute candidateId={candidateId} />} />
  </Routes></MemoryRouter></QueryClientProvider>);
  return data;
}

it("plays no tone while the exam opens, then one for moving, flagging and submitting", async () => {
  const play = vi.spyOn(cues, "play");
  const user = userEvent.setup();
  openExam("cue-ui");
  await screen.findByText("Answers saved");
  expect(play).not.toHaveBeenCalled();

  await user.click(screen.getByRole("button", { name: "Next" }));
  expect(play).toHaveBeenLastCalledWith("next");

  await user.click(screen.getByRole("button", { name: "Flag" }));
  expect(play).toHaveBeenLastCalledWith("flag");

  await user.click(screen.getByRole("button", { name: "Review and submit" }));
  await user.click(screen.getAllByRole("button", { name: "Finish & submit" })[0]!);
  await user.click(screen.getByRole("button", { name: "Confirm submission" }));
  await screen.findByText("Submission confirmed. Editing is closed.");
  expect(play).toHaveBeenCalledWith("submitted");
});

it("plays the chosen option's own note as soon as it is chosen, before it is saved", async () => {
  const choice = vi.spyOn(cues, "choice");
  const user = userEvent.setup();
  const data = openExam("cue-select");
  await screen.findByText("Answers saved");
  await user.click(screen.getByRole("button", { name: "Next" }));
  await user.click(screen.getByRole("radio", { name: data.questions[0].options[0].content }));
  // Option A: the lowest of the option notes.
  expect(choice).toHaveBeenCalledWith(0, true);
});
