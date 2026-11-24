import "fake-indexeddb/auto";
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { AttemptSnapshot } from "@shared/domain/attempt";
import { ExamRoute } from "./ExamRoute";

vi.mock("@/shared/a11y/announcer", async original => ({ ...await original<typeof import("@/shared/a11y/announcer")>(), announce: vi.fn() }));
// CodeMirror measures text; jsdom has no layout.
Range.prototype.getClientRects ??= () => [] as unknown as DOMRectList;
Range.prototype.getBoundingClientRect ??= () => new DOMRect();

declare const __ATTEMPT_PROVIDER_CASES__: { cases: { name: string; response: string; status: number }[] };
const wire = (name: string) => __ATTEMPT_PROVIDER_CASES__.cases.find(c => c.name === name)!;
const data = (name: string) => JSON.parse(wire(name).response).data;
const coding = (snapshot: AttemptSnapshot) => snapshot.questions.find(q => q.questionType === "Coding")!;
afterEach(() => { cleanup(); localStorage.clear(); vi.clearAllMocks(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

/** The attempt read answers with `attempt`; a run starts as the provider's queued run and polls as `job`. */
function serve(attempt: string, job = "coding-job-wrong-answer") {
  const queued = wire("code-run-accepted");
  const polled = JSON.parse(wire(job).response);
  polled.data.submissionId = data("code-run-accepted").submissionId;
  const fetcher = vi.fn<typeof fetch>(async (url, init) => {
    if (String(url).endsWith("/code-runs")) return new Response(queued.response, { status: queued.status });
    if (String(url).includes("/me/coding-jobs/")) return new Response(JSON.stringify(polled));
    if (init?.method === "PUT") throw new Error("unexpected save");
    return new Response(attempt);
  });
  vi.stubGlobal("fetch", fetcher);
  return fetcher;
}
function show(snapshot: AttemptSnapshot, candidateId: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const view = render(<QueryClientProvider client={client}><MemoryRouter initialEntries={[`/thi/${snapshot.attemptId}`]}><Routes>
    <Route path="/thi/:attemptId" element={<ExamRoute backendAttempt candidateId={candidateId} />} />
  </Routes></MemoryRouter></QueryClientProvider>);
  return { ...view, client };
}
async function openCoding(user: ReturnType<typeof userEvent.setup>, snapshot: AttemptSnapshot) {
  const position = [...snapshot.questions].sort((a, b) => a.position - b.position).findIndex(q => q.questionType === "Coding") + 1;
  await user.click(screen.getByRole("button", { name: new RegExp(`^Question ${position},`) }));
}

it("opens a resumed C Coding question with its statement, examples and saved program, and runs the saved program", async () => {
  const snapshot = data("coding-snapshot") as AttemptSnapshot, question = coding(snapshot);
  const fetcher = serve(wire("coding-snapshot").response);
  const user = userEvent.setup();
  const { client } = show(snapshot, "coding-ui");
  try {
    await screen.findByText("Answers saved");
    await openCoding(user, snapshot);
    expect(screen.getByText(question.content)).toBeInTheDocument();
    for (const label of ["Input", "Output", "Constraints"]) expect(screen.getByText(label, { selector: "strong" })).toBeInTheDocument();
    expect(screen.getByText(question.coding!.inputDescription)).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Sample 2" })).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Code editor, C" })).toHaveTextContent("scanf");

    await user.click(screen.getByRole("button", { name: /^Run/ }));
    expect(await screen.findByText("1 of 2 sample tests passed", undefined, { timeout: 4_000 })).toBeInTheDocument();
    const failed = within(screen.getByRole("region", { name: "Test results" })).getAllByRole("listitem")[0];
    expect(within(failed).getByLabelText("Your output")).toHaveTextContent("-14");
    const runs = fetcher.mock.calls.filter(([url]) => String(url).endsWith("/code-runs"));
    expect(runs.map(([url, init]) => [String(url), JSON.parse(String(init?.body)).expectedRevision]))
      .toEqual([[`/api/v1/exam-attempts/${snapshot.attemptId}/questions/${question.attemptQuestionId}/code-runs`, 1]]);
  } finally { client.clear(); }
});

it("does not run the starter code of an unanswered question: there is no saved program to test", async () => {
  const snapshot = data("coding-created") as AttemptSnapshot;
  const fetcher = serve(wire("coding-created").response);
  const user = userEvent.setup();
  const { client } = show(snapshot, "coding-starter");
  try {
    await screen.findByText("Answers saved");
    await openCoding(user, snapshot);
    await user.click(screen.getByRole("button", { name: /^Run/ }));
    expect(await screen.findByText("Couldn't run your code. Your answer is still saved.")).toBeInTheDocument();
    expect(fetcher.mock.calls.some(([url]) => String(url).endsWith("/code-runs"))).toBe(false);
  } finally { client.clear(); }
});

it("blocks a paper whose Coding question opens in a language other than C", async () => {
  const envelope = JSON.parse(wire("coding-created").response);
  const question = coding(envelope.data);
  question.coding!.languageCode = "python3";
  question.coding!.starterCodes = { ...question.coding!.starterCodes, python3: "" };
  serve(JSON.stringify(envelope));
  const { client } = show(envelope.data, "coding-python");
  try {
    expect(await screen.findByText(/^Unsupported paper: Coding\./)).toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: "Code editor, C" })).not.toBeInTheDocument();
  } finally { client.clear(); }
});
