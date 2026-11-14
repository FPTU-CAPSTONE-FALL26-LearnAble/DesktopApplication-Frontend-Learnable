import "fake-indexeddb/auto";
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { announce } from "@/shared/a11y/announcer";
import type { AttemptSnapshot, SubmissionRequest } from "@shared/domain/attempt";
import { ExamRoute } from "./ExamRoute";

vi.mock("@/shared/a11y/announcer", async original => ({ ...await original<typeof import("@/shared/a11y/announcer")>(), announce: vi.fn() }));
interface Wire { name: string; response: string; status: number; request: { operationId: string; answer: { selectedOptionIds: string[] } } & Partial<SubmissionRequest> }
declare const __ATTEMPT_PROVIDER_CASES__: { cases: Wire[] };
const wire = (name: string) => __ATTEMPT_PROVIDER_CASES__.cases.find(c => c.name === name)!;
const data = () => JSON.parse(wire("multiple-created").response).data as AttemptSnapshot;
const ordered = (snapshot: AttemptSnapshot) => [...snapshot.questions].sort((a, b) => a.position - b.position);
const multiple = (snapshot: AttemptSnapshot) => snapshot.questions.find(q => q.questionType === "Multiple")!;
const single = (snapshot: AttemptSnapshot) => snapshot.questions.find(q => q.questionType === "Single")!;
const content = (snapshot: AttemptSnapshot, optionId: string) => snapshot.questions.flatMap(q => q.options).find(o => o.optionId === optionId)!.content;
afterEach(() => { cleanup(); localStorage.clear(); vi.clearAllMocks(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

/** Each PUT answers with the next queued wire; anything else is the attempt read. */
function serve(snapshot: Wire, ...puts: (Wire | Error)[]) {
  const fetcher = vi.fn<typeof fetch>(async (url, init) => {
    if (init?.method === "PUT") {
      const next = puts.shift();
      if (!next || next instanceof Error) throw next ?? new Error("unexpected save");
      return new Response(next.response, { status: next.status });
    }
    if (String(url).endsWith("/submit")) return new Response(wire("multiple-submission").response);
    if (String(url).endsWith("/operations/status")) return new Response(wire("multiple-operation-accepted").response);
    return new Response(snapshot.response);
  });
  vi.stubGlobal("fetch", fetcher);
  return fetcher;
}
function operations(...saves: Wire[]) {
  const ids = vi.spyOn(crypto, "randomUUID");
  for (const save of saves) ids.mockReturnValueOnce(save.request.operationId as ReturnType<typeof crypto.randomUUID>);
  return ids;
}
function show(candidateId: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const view = render(<QueryClientProvider client={client}><MemoryRouter initialEntries={[`/thi/${data().attemptId}`]}><Routes>
    <Route path="/thi/:attemptId" element={<ExamRoute backendAttempt candidateId={candidateId} />} />
  </Routes></MemoryRouter></QueryClientProvider>);
  return { ...view, client };
}
/** Opens a question from the contents table, as a keyboard user would. */
async function open(user: ReturnType<typeof userEvent.setup>, snapshot: AttemptSnapshot, questionId: string) {
  if (!screen.queryByRole("button", { name: "Navigate to table of contents" })) await user.click(screen.getByRole("button", { name: "Next" }));
  await user.click(screen.getByRole("button", { name: "Navigate to table of contents" }));
  const position = ordered(snapshot).findIndex(q => q.attemptQuestionId === questionId) + 1;
  await user.click(screen.getByRole("button", { name: new RegExp(`^${position} `) }));
}
async function toggle(user: ReturnType<typeof userEvent.setup>, name: string) {
  screen.getByRole("checkbox", { name }).focus();
  await user.keyboard(" ");
}

it("answers a paper mixing single choice and multiple response, selecting and deselecting by keyboard and hearing the count", async () => {
  const snapshot = data(), choose = wire("multiple-single-save"), first = wire("multiple-save"), more = wire("multiple-save-more");
  operations(choose, first, more);
  const fetcher = serve(wire("multiple-created"), choose, first, more);
  const user = userEvent.setup();
  const { client } = show("multiple-ui");
  try {
    await screen.findByText("Answers saved");
    await open(user, snapshot, single(snapshot).attemptQuestionId);
    await user.click(screen.getByRole("radio", { name: content(snapshot, choose.request.answer.selectedOptionIds[0]) }));
    await screen.findByText("Answers saved");
    await open(user, snapshot, multiple(snapshot).attemptQuestionId);
    const group = screen.getByRole("group", { name: "Select one or more alternatives" });
    const [a, c] = more.request.answer.selectedOptionIds.map(option => content(snapshot, option));
    const firstOption = content(snapshot, first.request.answer.selectedOptionIds[0]);
    await toggle(user, firstOption);
    expect(announce).toHaveBeenLastCalledWith("1 option selected");
    await screen.findByText("Answers saved");
    await toggle(user, firstOption === a ? c : a);
    expect(announce).toHaveBeenLastCalledWith("2 options selected");
    await screen.findByText("Answers saved");
    for (const name of [a, c]) expect(within(group).getByRole("checkbox", { name })).toBeChecked();
    const puts = fetcher.mock.calls.filter(([, init]) => init?.method === "PUT").map(([, init]) => JSON.parse(String(init?.body)));
    expect(puts).toEqual([choose.request, first.request, more.request]);
    await user.click(screen.getByRole("button", { name: "Navigate to table of contents" }));
    expect(screen.getByRole("button", { name: /^1 Answered/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^2 Answered/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: `${ordered(snapshot).indexOf(multiple(snapshot)) + 1} Answered Multiple response` })).toBeInTheDocument();
  } finally { client.clear(); }
});

it("recovers a selection whose save was lost after the exam window reloads", async () => {
  const snapshot = data(), first = wire("multiple-save"), more = wire("multiple-save-more");
  operations(first, more);
  serve(wire("multiple-created"), first, new TypeError("lost save response"));
  const user = userEvent.setup();
  const before = show("multiple-reload");
  const [a, c] = more.request.answer.selectedOptionIds.map(option => content(snapshot, option));
  const firstOption = content(snapshot, first.request.answer.selectedOptionIds[0]);
  try {
    await screen.findByText("Answers saved");
    await open(user, snapshot, multiple(snapshot).attemptQuestionId);
    await toggle(user, firstOption);
    await screen.findByText("Answers saved");
    await toggle(user, firstOption === a ? c : a);
    await screen.findByRole("button", { name: "Recover answers" });
  } finally { before.client.clear(); before.unmount(); }
  const fetcher = serve(wire("multiple-snapshot"));
  const after = show("multiple-reload");
  try {
    await screen.findByText("Answers saved");
    await open(user, snapshot, multiple(snapshot).attemptQuestionId);
    for (const name of [a, c]) expect(screen.getByRole("checkbox", { name })).toBeChecked();
    expect(fetcher.mock.calls.filter(([, init]) => init?.method === "PUT")).toHaveLength(0);
    expect(fetcher.mock.calls.some(([url]) => String(url).endsWith("/operations/status"))).toBe(true);
  } finally { after.client.clear(); }
});

it("submits a multiple-response selection as a final answer and shows its outcome", async () => {
  const snapshot = data(), first = wire("multiple-save"), more = wire("multiple-save-more"), submission = wire("multiple-submission");
  const final = submission.request.finalAnswers![0];
  const ids = operations(first, more);
  ids.mockReturnValueOnce(final.operationId as ReturnType<typeof crypto.randomUUID>)
    .mockReturnValue(submission.request.operationId as ReturnType<typeof crypto.randomUUID>);
  const fetcher = serve(wire("multiple-created"), first, more, new TypeError("lost save response"));
  const user = userEvent.setup();
  const { client } = show("multiple-submit");
  try {
    await screen.findByText("Answers saved");
    await open(user, snapshot, multiple(snapshot).attemptQuestionId);
    const [a, c] = more.request.answer.selectedOptionIds.map(option => content(snapshot, option));
    const firstOption = content(snapshot, first.request.answer.selectedOptionIds[0]);
    await toggle(user, firstOption);
    await screen.findByText("Answers saved");
    await toggle(user, firstOption === a ? c : a);
    await screen.findByText("Answers saved");
    // Leave only the recorded final selection; its save is lost, so it goes with the submission.
    const keep = content(snapshot, final.answer.selectedOptionIds[0]);
    await toggle(user, keep === a ? c : a);
    expect(announce).toHaveBeenLastCalledWith("1 option selected");
    await screen.findByRole("button", { name: "Recover answers" });
    await user.click(screen.getByRole("button", { name: "Submit attempt" }));
    await user.click(screen.getByRole("button", { name: "Confirm submission" }));
    await screen.findByText("Submission confirmed. Editing is closed.");
    const sent = fetcher.mock.calls.find(([url]) => String(url).endsWith("/submit"))!;
    expect(JSON.parse(String(sent[1]?.body))).toEqual(submission.request);
    expect(screen.getByText(`Question ${multiple(snapshot).position}: Accepted by the server.`)).toBeInTheDocument();
  } finally { client.clear(); }
});

