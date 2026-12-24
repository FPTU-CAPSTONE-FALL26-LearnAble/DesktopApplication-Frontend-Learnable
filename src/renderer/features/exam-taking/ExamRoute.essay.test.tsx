import "fake-indexeddb/auto";
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { AttemptSnapshot } from "@shared/domain/attempt";
import { ESSAY_TEXT_MAX } from "@shared/contracts/attempt";
import { announce } from "@/shared/a11y/announcer";
import { serverClock } from "@/lib/time/serverClock";
import { ExamRoute } from "./ExamRoute";

// jsdom has no layout; CodeMirror (the PlantUML editor) measures text ranges after updates.
Range.prototype.getClientRects ??= () => [] as unknown as DOMRectList;
Range.prototype.getBoundingClientRect ??= () => new DOMRect();

vi.mock("@/shared/a11y/announcer", async original => ({ ...await original<typeof import("@/shared/a11y/announcer")>(), announce: vi.fn() }));

declare const __ATTEMPT_PROVIDER_CASES__: { cases: { name: string; response: string }[] };
const wire = (name: string) => __ATTEMPT_PROVIDER_CASES__.cases.find(c => c.name === name)!;
afterEach(() => { cleanup(); localStorage.clear(); vi.clearAllMocks(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

/** The provider's created paper (Single, Multiple, Essay with a 500-word limit); each save is acknowledged. */
function serve(change?: (snapshot: AttemptSnapshot) => void) {
  const envelope = JSON.parse(wire("created").response);
  change?.(envelope.data);
  const data = envelope.data as AttemptSnapshot;
  serverClock.sync(data.serverNow, Date.now(), Date.now());
  const fetcher = vi.fn<typeof fetch>(async (url, init) => {
    if (init?.method !== "PUT") return new Response(JSON.stringify(envelope));
    const body = JSON.parse(String(init.body));
    const ack = JSON.parse(wire("single-save").response);
    Object.assign(ack.data, { attemptId: data.attemptId, attemptQuestionId: String(url).split("/").pop(),
      operationId: body.operationId, acceptedRevision: body.revision, serverNow: data.serverNow, deadlineAt: data.deadlineAt });
    return new Response(JSON.stringify(ack));
  });
  vi.stubGlobal("fetch", fetcher);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><MemoryRouter initialEntries={[`/thi/${data.attemptId}`]}><Routes>
    <Route path="/thi/:attemptId" element={<ExamRoute candidateId="essay-ui" />} />
  </Routes></MemoryRouter></QueryClientProvider>);
  const essay = data.questions.find(q => q.questionType === "Essay")!;
  const saves = () => fetcher.mock.calls.filter(([, init]) => init?.method === "PUT").map(([url, init]) => [String(url), JSON.parse(String(init?.body)).answer]);
  return { data, essay, saves, client };
}
async function openEssay(user: ReturnType<typeof userEvent.setup>, position = 3) {
  await screen.findByText("Answers saved");
  await user.click(screen.getByRole("button", { name: new RegExp(`^Question ${position},`) }));
  return screen.getByRole("textbox", { name: "Write your essay" });
}

it("opens a paper with an Essay question, reads its word limit with the question, and saves after typing stops (T7, T8)", async () => {
  const { essay, saves, client } = serve();
  const user = userEvent.setup();
  try {
    const field = await openEssay(user);
    expect(screen.getByRole("heading", { name: /Essay question Word limit: 500 words\./ })).toBeInTheDocument();
    await user.type(field, "Hello  world");
    expect(saves()).toEqual([]);
    expect(field).toHaveValue("Hello  world");
    expect(screen.getByText("2 of 500 words")).toBeInTheDocument();
    await waitFor(() => expect(saves()).toEqual([[expect.stringMatching(new RegExp(`/answers/${essay.attemptQuestionId}$`)),
      { kind: "Essay", text: "Hello  world" }]]), { timeout: 3_000 });
    await screen.findByText("Answers saved");
    expect(field).toHaveValue("Hello  world");
  } finally { client.clear(); }
});

it("saves at once when the student leaves the question, without waiting (T7)", async () => {
  const { saves, client } = serve();
  const user = userEvent.setup();
  try {
    const field = await openEssay(user);
    await user.type(field, "Last words");
    await user.click(screen.getByRole("button", { name: "Previous" }));
    expect(saves().map(([, answer]) => answer)).toEqual([{ kind: "Essay", text: "Last words" }]);
  } finally { client.clear(); }
});

it("speaks the counts on Ctrl+Shift+L, and says once when the limit is crossed each way", async () => {
  const { client } = serve();
  const user = userEvent.setup();
  try {
    const field = await openEssay(user);
    await user.type(field, "one two{Enter}three");
    vi.mocked(announce).mockClear();
    await user.keyboard("{Control>}{Shift>}L{/Shift}{/Control}");
    expect(announce).toHaveBeenCalledWith("3 of 500 words, 2 lines");
    expect(field).toHaveValue("one two\nthree");

    vi.mocked(announce).mockClear();
    await user.click(field);
    await user.paste(" word".repeat(498));
    await user.type(field, " more");
    expect(screen.getByText("502 words, 2 over the 500-word limit")).toBeInTheDocument();
    expect(vi.mocked(announce).mock.calls.map(([message]) => message)).toEqual(["Over the 500-word limit. You can keep writing."]);
    await user.type(field, "{Backspace}".repeat(10));
    expect(vi.mocked(announce).mock.calls.at(-1)?.[0]).toBe("Back within the 500-word limit.");
  } finally { client.clear(); }
});

it("refuses text beyond the exam service's limit at the field, and says so", async () => {
  const { client } = serve();
  const user = userEvent.setup();
  try {
    const field = await openEssay(user);
    await user.click(field);
    await user.paste("x".repeat(ESSAY_TEXT_MAX + 5));
    expect((field as HTMLTextAreaElement).value).toHaveLength(ESSAY_TEXT_MAX);
    expect(announce).toHaveBeenCalledWith(expect.stringMatching(/100,000-character limit/), { assertive: true });
  } finally { client.clear(); }
});

it("opens a PlantUML question in the PlantUML workspace, shows its line count and saves the code as text", async () => {
  const { essay, saves, client } = serve(snapshot => {
    const essay = snapshot.questions.find(q => q.questionType === "Essay")!;
    essay.answerFormat = "PlantUml";
    essay.maxWords = null;
  });
  const user = userEvent.setup();
  try {
    await screen.findByText("Answers saved");
    expect(screen.getByText(/1 PlantUML/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /^Question 3,/ }));
    expect(screen.queryByRole("textbox", { name: "Write your essay" })).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "PlantUML code" })).toBeInTheDocument();
    // No renderer in the exam window: the code is still the answer.
    expect(screen.getByText("Diagrams can't be drawn here. Your code is your answer and is still saved.")).toBeInTheDocument();
    const editor = screen.getByRole("textbox", { name: "PlantUML code editor" });
    await user.click(editor);
    await user.keyboard("@startuml{Enter}A -> B{Enter}@enduml");
    // The count follows the editor's 1 s save delay, which is also how long findByText waits by default.
    expect(await screen.findByText("3 lines", undefined, { timeout: 5000 })).toBeInTheDocument();
    await waitFor(() => expect(saves()).toContainEqual([expect.stringContaining(essay.attemptQuestionId),
      expect.objectContaining({ text: expect.stringMatching(/^@startuml\nA -> B\n@enduml/) })]), { timeout: 5000 });
  } finally { client.clear(); }
}, 20_000);
