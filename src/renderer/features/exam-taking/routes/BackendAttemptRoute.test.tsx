import "fake-indexeddb/auto";
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { openScheduleAttempt } from "@/api/attempt";
import { ExamRoute } from "./ExamRoute";
import userEvent from "@testing-library/user-event";
import { serverClock } from "@/lib/time/serverClock";
import { openAttemptAnswers } from "../machine/attemptAnswers";
import { createBackendAnswerStorage } from "../persistence/backendAnswerStorage";
import type { SelectionAnswer, SubmissionRequest } from "@shared/domain/attempt";

declare const __ATTEMPT_PROVIDER_CASES__: { cases: { name: string; response: string; request: SubmissionRequest<SelectionAnswer> }[] };
const cases = __ATTEMPT_PROVIDER_CASES__.cases;
afterEach(() => { cleanup(); localStorage.clear(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

it.each([false, true])("reconciles the provider receipt and only requests signed release for a protected attempt (%s)", async protectedAttempt => {
  const start = cases.find(c => c.name === "submission-start")!;
  const accepted = cases.find(c => c.name === "submission-accepted")!;
  const data = JSON.parse(start.response).data;
  const result = JSON.parse(accepted.response).data;
  const request = accepted.request;
  serverClock.sync(data.serverNow, Date.now(), Date.now());
  vi.spyOn(crypto, "randomUUID").mockReturnValueOnce(request.finalAnswers[0].operationId as ReturnType<typeof crypto.randomUUID>)
    .mockReturnValue(request.operationId as ReturnType<typeof crypto.randomUUID>);
  const presentSubmission = vi.fn().mockResolvedValueOnce({ ok: false })
    .mockResolvedValue({ ok: true, state: { reason: "verified-submission" } });
  const emergencyExit = vi.fn(), admissionFailed = vi.fn();
  vi.stubGlobal("learnable", { lockdown: { presentSubmission, emergencyExit, admissionFailed } });
  const admission = protectedAttempt ? { schemaVersion: 1 as const, purpose: "exam-admission" as const,
    attemptId: data.attemptId, sessionId: data.attemptId, examId: data.examScheduleId, candidateId: "submit-ui",
    policyId: "policy", policyVersion: 1, lockdownId: "lockdown", deviceChallenge: "a".repeat(64),
    policyChallenge: "b".repeat(64), deadline: Date.parse(data.deadlineAt), serverTime: 0, issuedAt: 0, expiresAt: 60000 } : undefined;
  const document = { keyId: "test-key", payload: "service-transport", signature: "A".repeat(86) + "==" };
  const fetcher = vi.fn<typeof fetch>(async (_url, init) => {
    if (init?.method === "PUT") throw new TypeError("lost save response");
    if (String(_url).endsWith("/exam-submission-status")) return Response.json(document);
    if (String(_url).endsWith("/submit")) return new Response(accepted.response);
    return new Response(start.response);
  });
  vi.stubGlobal("fetch", fetcher);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  try {
    render(<QueryClientProvider client={client}><MemoryRouter initialEntries={[`/thi/${data.attemptId}`]}><Routes>
      <Route path="/thi/:attemptId" element={<ExamRoute backendAttempt candidateId="submit-ui" admission={admission} />} />
    </Routes></MemoryRouter></QueryClientProvider>);
    await screen.findByText("Answers saved");
    await userEvent.click(screen.getByRole("button", { name: "Next" }));
    const option = data.questions[0].options.find((o: { optionId: string }) => o.optionId === request.finalAnswers[0].answer.selectedOptionIds[0]);
    await userEvent.click(screen.getByRole("radio", { name: option.content }));
    await screen.findByRole("button", { name: "Recover answers" });
    await userEvent.click(screen.getByRole("button", { name: "Submit attempt" }));
    await userEvent.click(screen.getByRole("button", { name: "Confirm submission" }));
    if (protectedAttempt) {
      expect(await screen.findByRole("alert")).toHaveTextContent("Signed submission could not be verified");
      expect(screen.queryByText(result.receipt.receiptId)).not.toBeInTheDocument();
      await userEvent.click(screen.getByRole("button", { name: "Retry signed verification" }));
      await screen.findByText("Signed submission verified. Exam restrictions released.");
      expect(presentSubmission).toHaveBeenCalledTimes(2);
      expect(presentSubmission).toHaveBeenLastCalledWith(expect.objectContaining({ lockdownId: admission!.lockdownId, document }));
      expect(fetcher.mock.calls.filter(([url]) => String(url).endsWith("/submit"))).toHaveLength(1);
    } else expect(presentSubmission).not.toHaveBeenCalled();
    await screen.findByText("Submission confirmed. Editing is closed.");
    expect(screen.getByText(result.receipt.receiptId)).toBeInTheDocument();
    expect(screen.queryByRole("radio")).not.toBeInTheDocument();
    const sent = fetcher.mock.calls.find(([url]) => String(url).endsWith("/submit"))!;
    expect(JSON.parse(sent[1]?.body as string)).toEqual(request);
    expect(emergencyExit).not.toHaveBeenCalled();
    expect(admissionFailed).not.toHaveBeenCalled();
  } finally { client.clear(); }
});

it("keeps a restarted view locked until its pending save is verified against the provider snapshot", async () => {
  const wire = cases.find(c => c.name === "single-created")!;
  const data = JSON.parse(wire.response).data;
  const ack = JSON.parse(cases.find(c => c.name === "single-save")!.response).data;
  const resumed = cases.find(c => c.name === "single-resumed")!;
  const accepted = JSON.parse(resumed.response).data.answers[0];
  serverClock.sync(data.serverNow, Date.now(), Date.now());
  const storage = createBackendAnswerStorage("restarted-ui", data.attemptId);
  const initial = await openAttemptAnswers(data, "restarted-ui", storage);
  initial.close();
  const record = storage.read()!;
  record.editSequence = 1;
  record.questions[0].draft = { editId: 1, selectedOptionIds: [accepted.answer.selectedOptionIds[0]] };
  record.questions[0].pending = { editId: 1, operationId: ack.operationId, baseRevision: 0, revision: 1,
    answer: { kind: "Single", selectedOptionIds: [accepted.answer.selectedOptionIds[0]] } };
  storage.write(record);
  let respond!: (response: Response) => void;
  const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(new Response(wire.response))
    .mockImplementationOnce(() => new Promise(resolve => { respond = resolve; }))
    .mockResolvedValueOnce(new Response(resumed.response));
  vi.stubGlobal("fetch", fetcher);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  try {
    render(<QueryClientProvider client={client}><MemoryRouter initialEntries={[`/thi/${data.attemptId}`]}><Routes>
      <Route path="/thi/:attemptId" element={<ExamRoute backendAttempt candidateId="restarted-ui" authoritativeDeadline={Date.parse(data.deadlineAt)} />} />
    </Routes></MemoryRouter></QueryClientProvider>);
    await screen.findByText("Loading saved answers…");
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));
    await userEvent.click(screen.getByRole("button", { name: "Next" }));
    for (const radio of screen.getAllByRole("radio")) expect(radio).toBeDisabled();
    respond(new Response(cases.find(c => c.name === "single-operation-accepted")!.response));
    await screen.findByText("Answers saved");
    const option = data.questions[0].options.find((o: { optionId: string }) => o.optionId === accepted.answer.selectedOptionIds[0]);
    expect(screen.getByRole("radio", { name: option.content })).toBeChecked();
    for (const radio of screen.getAllByRole("radio")) expect(radio).toBeEnabled();
    expect(globalThis.document.querySelector(`time[datetime="${data.deadlineAt}"]`)).toBeInTheDocument();
    expect(fetcher).toHaveBeenCalledTimes(3);
  } finally { client.clear(); }
});

it("recovers by itself after a lost save and closes editing when the provider has finalized", async () => {
  const wire = cases.find(c => c.name === "single-created")!;
  const data = JSON.parse(wire.response).data;
  const first = JSON.parse(cases.find(c => c.name === "single-save")!.response).data;
  vi.spyOn(crypto, "randomUUID").mockReturnValue(first.operationId);
  const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(new Response(wire.response))
    .mockRejectedValueOnce(new TypeError("lost"))
    .mockResolvedValueOnce(new Response(cases.find(c => c.name === "single-operation-accepted")!.response))
    .mockResolvedValueOnce(new Response(cases.find(c => c.name === "single-finalized")!.response))
    .mockResolvedValueOnce(new Response(cases.find(c => c.name === "single-finalized")!.response));
  vi.stubGlobal("fetch", fetcher);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  try {
    render(<QueryClientProvider client={client}><MemoryRouter initialEntries={[`/thi/${data.attemptId}`]}><Routes>
      <Route path="/thi/:attemptId" element={<ExamRoute backendAttempt candidateId="recovery-ui" />} />
    </Routes></MemoryRouter></QueryClientProvider>);
    await screen.findByText("Answers saved");
    await userEvent.click(screen.getByRole("button", { name: "Next" }));
    await userEvent.click(screen.getAllByRole("radio")[0]);
    await screen.findByText("Submission confirmed. Editing is closed.", undefined, { timeout: 3000 });
    expect(screen.queryByRole("radio")).not.toBeInTheDocument();
    expect(fetcher).toHaveBeenCalledTimes(5);
  } finally { client.clear(); }
});

it.each([
  // Only an essay question blocks a paper; its multiple-response question is answerable.
  ["created", /^Unsupported paper: Essay\. Editing is blocked\./],
  ["finalized", /attempt submitted/i],
])("shows the provider %s outcome without mounting provisional saves or submission", async (name, message) => {
  const wire = cases.find(c => c.name === name)!;
  const data = JSON.parse(wire.response).data;
  const fetcher = vi.fn(async () => new Response(wire.response));
  vi.stubGlobal("fetch", fetcher);
  const attempt = await openScheduleAttempt(data.examScheduleId, { recoverFirst: true });
  fetcher.mockClear();
  const storage = vi.spyOn(Storage.prototype, "setItem");
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  try {
    render(<QueryClientProvider client={client}><MemoryRouter initialEntries={[`/thi/${data.attemptId}`]}><Routes>
      <Route path="/thi/:attemptId" element={<ExamRoute knownAttempt={attempt} candidateId="student" />} />
    </Routes></MemoryRouter></QueryClientProvider>);
    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(screen.getByText(data.attemptId)).toBeInTheDocument();
    expect(globalThis.document.querySelector(`time[datetime="${data.deadlineAt}"]`)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /submit|nộp bài/i })).not.toBeInTheDocument();
    expect(fetcher).not.toHaveBeenCalled();
    expect(storage).not.toHaveBeenCalled();
  } finally { storage.mockRestore(); client.clear(); }
});

it("restores a Single paper's accepted selections and enables durable editing", async () => {
  const wire = cases.find(c => c.name === "single-resumed")!;
  const data = JSON.parse(wire.response).data;
  const fetcher = vi.fn(async (_url: string) => new Response(wire.response));
  vi.stubGlobal("fetch", fetcher);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  try {
    render(<QueryClientProvider client={client}><MemoryRouter initialEntries={[`/thi/${data.attemptId}`]}><Routes>
      <Route path="/thi/:attemptId" element={<ExamRoute backendAttempt candidateId="student" authoritativeDeadline={Date.parse(data.deadlineAt)} />} />
    </Routes></MemoryRouter></QueryClientProvider>);
    await screen.findByText("Answers saved");
    await userEvent.click(screen.getByRole("button", { name: "Next" }));
    const selectedId = data.answers[0].answer.selectedOptionIds[0];
    const selected = data.questions[0].options.find((o: { optionId: string }) => o.optionId === selectedId);
    expect(screen.getByRole("radio", { name: selected.content })).toBeChecked();
    for (const option of screen.getAllByRole("radio")) expect(option).toBeEnabled();
    expect(fetcher.mock.calls.map(([url]) => url)).toEqual([`/api/v1/exam-attempts/${data.attemptId}`]);
  } finally { client.clear(); }
});

it("saves a selection through the provider contract and reports saved after acknowledgment", async () => {
  const wire = cases.find(c => c.name === "single-created")!;
  const save = cases.find(c => c.name === "single-save")!;
  const data = JSON.parse(wire.response).data;
  const ack = JSON.parse(save.response).data;
  vi.spyOn(crypto, "randomUUID").mockReturnValue(ack.operationId);
  const fetcher = vi.fn(async (_url, init) => new Response(init?.method === "PUT" ? save.response : wire.response));
  vi.stubGlobal("fetch", fetcher);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  try {
    render(<QueryClientProvider client={client}><MemoryRouter initialEntries={[`/thi/${data.attemptId}`]}><Routes>
      <Route path="/thi/:attemptId" element={<ExamRoute backendAttempt candidateId="student" />} />
    </Routes></MemoryRouter></QueryClientProvider>);
    await screen.findByText("Answers saved");
    await userEvent.click(screen.getByRole("button", { name: "Next" }));
    const selectedId = JSON.parse(cases.find(c => c.name === "single-resumed")!.response).data.answers[0].answer.selectedOptionIds[0];
    const option = data.questions[0].options.find((o: { optionId: string }) => o.optionId === selectedId);
    await userEvent.click(screen.getByRole("radio", { name: option.content }));
    expect(await screen.findByText("Answers saved")).toBeInTheDocument();
    expect(fetcher.mock.calls.find(([, init]) => init?.method === "PUT")?.[0]).toBe(`/api/v1/exam-attempts/${data.attemptId}/answers/${data.questions[0].attemptQuestionId}`);
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  } finally { client.clear(); }
});

it("shows a recoverable storage error, prevents an unsafe send, and retries the original selection", async () => {
  const wire = cases.find(c => c.name === "single-created")!;
  const save = cases.find(c => c.name === "single-save")!;
  const data = JSON.parse(wire.response).data;
  const ack = JSON.parse(save.response).data;
  vi.spyOn(crypto, "randomUUID").mockReturnValue(ack.operationId);
  const fetcher = vi.fn(async (_url, init) => new Response(init?.method === "PUT" ? save.response : wire.response));
  vi.stubGlobal("fetch", fetcher);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  try {
    render(<QueryClientProvider client={client}><MemoryRouter initialEntries={[`/thi/${data.attemptId}`]}><Routes>
      <Route path="/thi/:attemptId" element={<ExamRoute backendAttempt candidateId="student" />} />
    </Routes></MemoryRouter></QueryClientProvider>);
    await screen.findByText("Answers saved");
    await userEvent.click(screen.getByRole("button", { name: "Next" }));
    vi.spyOn(Storage.prototype, "setItem").mockImplementationOnce(() => { throw new Error("disk full"); });
    const selectedId = JSON.parse(cases.find(c => c.name === "single-resumed")!.response).data.answers[0].answer.selectedOptionIds[0];
    const option = data.questions[0].options.find((o: { optionId: string }) => o.optionId === selectedId);
    await userEvent.click(screen.getByRole("radio", { name: option.content }));
    expect(await screen.findByRole("alertdialog")).toHaveTextContent("Local answer storage failed");
    expect(fetcher.mock.calls.filter(([, init]) => init?.method === "PUT")).toHaveLength(0);
    await userEvent.click(screen.getByRole("button", { name: "Retry storage" }));
    await screen.findByText("Answers saved");
    expect(screen.getByRole("radio", { name: option.content })).toBeChecked();
    expect(fetcher.mock.calls.filter(([, init]) => init?.method === "PUT")).toHaveLength(1);
  } finally { client.clear(); }
});

it.each(["suspended", "deadline"])("keeps %s attempts closed for answer changes", async reason => {
  const wire = cases.find(c => c.name === "single-created")!;
  const data = JSON.parse(wire.response).data;
  if (reason === "deadline") vi.spyOn(serverClock, "now").mockReturnValue(Date.parse(data.deadlineAt));
  const fetcher = vi.fn(async () => new Response(wire.response));
  vi.stubGlobal("fetch", fetcher);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  try {
    render(<QueryClientProvider client={client}><MemoryRouter initialEntries={[`/thi/${data.attemptId}`]}><Routes>
      <Route path="/thi/:attemptId" element={<ExamRoute backendAttempt candidateId="student" answeringAllowed={reason !== "suspended"} />} />
    </Routes></MemoryRouter></QueryClientProvider>);
    // A dialog in the middle of the screen says why; nothing behind it can be changed. At the deadline the attempt is
    // finalized; this fixture cannot confirm that, so the submission problem is what the student is shown.
    // "Time is up" comes first and is replaced by the submission problem once the status check fails.
    if (reason === "deadline") {
      await waitFor(() => expect(screen.getByRole("alertdialog")).toHaveTextContent(/Submission is unconfirmed/));
      // The dialog itself holds focus, so a screen reader or Read aloud says its title and message.
      expect(screen.getByRole("alertdialog")).toHaveFocus();
      expect(screen.getByRole("alertdialog")).toHaveAccessibleName("Submission problem");
    }
    else {
      // Suspension is explained by the host's suspension panel; the player only stops answers changing.
      await screen.findByText("Answers saved");
      await userEvent.click(screen.getByRole("button", { name: "Next" }));
      await waitFor(() => { for (const option of screen.getAllByRole("radio")) expect(option).toBeDisabled(); });
    }
    expect(fetcher).toHaveBeenCalledTimes(reason === "deadline" ? 2 : 1);
  } finally { client.clear(); }
});

it("recovers the receipt at expiry without submitting or granting normal unlock authority", async () => {
  const start = cases.find(c => c.name === "single-conflict-snapshot")!;
  const finalized = cases.find(c => c.name === "single-finalized")!;
  const data = JSON.parse(start.response).data;
  vi.spyOn(serverClock, "now").mockReturnValue(Date.parse(data.deadlineAt));
  const presentSubmission = vi.fn(), emergencyExit = vi.fn();
  vi.stubGlobal("learnable", { lockdown: { presentSubmission, emergencyExit } });
  const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(new Response(start.response))
    .mockResolvedValue(new Response(finalized.response));
  vi.stubGlobal("fetch", fetcher);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  try {
    render(<QueryClientProvider client={client}><MemoryRouter initialEntries={[`/thi/${data.attemptId}`]}><Routes>
      <Route path="/thi/:attemptId" element={<ExamRoute backendAttempt candidateId="expiry" />} />
    </Routes></MemoryRouter></QueryClientProvider>);
    await screen.findByText("Submission confirmed. Editing is closed.");
    expect(screen.getByText(JSON.parse(finalized.response).data.receipt.receiptId)).toBeInTheDocument();
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(fetcher.mock.calls.every(([, init]) => !init?.method || init.method === "GET")).toBe(true);
    expect(presentSubmission).not.toHaveBeenCalled();
    expect(emergencyExit).not.toHaveBeenCalled();
  } finally { client.clear(); }
});

it("keeps storage retry available beside a recovered receipt for an unapplied successor selection", async () => {
  const start = cases.find(c => c.name === "submission-start")!;
  const finalized = cases.find(c => c.name === "submission-finalized")!;
  const data = JSON.parse(start.response).data;
  serverClock.sync(data.serverNow, Date.now(), Date.now());
  let respond!: (response: Response) => void;
  const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(new Response(start.response))
    .mockImplementationOnce(() => new Promise(resolve => { respond = resolve; }))
    .mockResolvedValue(new Response(finalized.response));
  vi.stubGlobal("fetch", fetcher);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  try {
    render(<QueryClientProvider client={client}><MemoryRouter initialEntries={[`/thi/${data.attemptId}`]}><Routes>
      <Route path="/thi/:attemptId" element={<ExamRoute backendAttempt candidateId="failed-successor-ui" />} />
    </Routes></MemoryRouter></QueryClientProvider>);
    await screen.findByText("Answers saved");
    await userEvent.click(screen.getByRole("button", { name: "Next" }));
    await userEvent.click(screen.getByRole("radio", { name: data.questions[0].options[2].content }));
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));
    vi.spyOn(Storage.prototype, "setItem").mockImplementationOnce(() => { throw new Error("disk full"); });
    await userEvent.click(screen.getByRole("radio", { name: data.questions[0].options[0].content }));
    await screen.findByRole("button", { name: "Retry storage" });
    respond(new Response(cases.find(c => c.name === "submission-save-finalized")!.response, { status: 409 }));
    await screen.findByText("Submission confirmed. Editing is closed.");
    await userEvent.click(screen.getByRole("button", { name: "Retry storage" }));
    expect(createBackendAnswerStorage("failed-successor-ui", data.attemptId).read()?.questions[0].draft?.selectedOptionIds)
      .toEqual([data.questions[0].options[0].optionId]);
    expect(screen.queryByRole("button", { name: "Retry storage" })).not.toBeInTheDocument();
    expect(fetcher).toHaveBeenCalledTimes(3);
  } finally { client.clear(); }
});

it("retains the live answer operation across a parent rerender", async () => {
  const wire = cases.find(c => c.name === "single-created")!;
  const save = cases.find(c => c.name === "single-save")!;
  const data = JSON.parse(wire.response).data;
  const ack = JSON.parse(save.response).data;
  vi.spyOn(crypto, "randomUUID").mockReturnValue(ack.operationId);
  let respond!: (response: Response) => void;
  const fetcher = vi.fn().mockImplementation(async () => new Response(wire.response));
  vi.stubGlobal("fetch", fetcher);
  const attempt = await openScheduleAttempt(data.examScheduleId, { recoverFirst: true });
  fetcher.mockImplementation(() => new Promise<Response>(resolve => { respond = resolve; }));
  fetcher.mockClear();
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const view = () => <QueryClientProvider client={client}><MemoryRouter initialEntries={[`/thi/${data.attemptId}`]}><Routes>
    <Route path="/thi/:attemptId" element={<ExamRoute knownAttempt={attempt} candidateId="student" />} />
  </Routes></MemoryRouter></QueryClientProvider>;
  try {
    const rendered = render(view());
    await screen.findByText("Answers saved");
    await userEvent.click(screen.getByRole("button", { name: "Next" }));
    const selectedId = JSON.parse(cases.find(c => c.name === "single-resumed")!.response).data.answers[0].answer.selectedOptionIds[0];
    const option = data.questions[0].options.find((o: { optionId: string }) => o.optionId === selectedId);
    await userEvent.click(screen.getByRole("radio", { name: option.content }));
    rendered.rerender(view());
    respond(new Response(save.response));
    await screen.findByText("Answers saved");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(fetcher).toHaveBeenCalledTimes(1);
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
      <Route path="/thi/:attemptId" element={<ExamRoute backendAttempt candidateId="student" />} />
    </Routes></MemoryRouter></QueryClientProvider>);
    expect(await screen.findByRole("alert")).toHaveTextContent("Unable to load a valid exam attempt");
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("radio")).not.toBeInTheDocument();
  } finally { client.clear(); }
});

it("keeps answering through a full outage, says so without alarm, and delivers the retained answers when the service returns", async () => {
  const created = cases.find(c => c.name === "single-created")!, save = cases.find(c => c.name === "single-save")!;
  const absent = cases.find(c => c.name === "single-operation-absent")!;
  const data = JSON.parse(created.response).data;
  const [first, second] = data.questions[0].options;
  serverClock.sync(data.serverNow, Date.now(), Date.now());
  let online = true;
  const delivered: { option: string; revision: number }[] = [];
  vi.stubGlobal("fetch", vi.fn<typeof fetch>(async (url, init) => {
    if (!online) throw new TypeError("lost");
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    if (init?.method === "PUT") {
      delivered.push({ option: body.answer.selectedOptionIds[0], revision: body.revision });
      const ack = JSON.parse(save.response);
      ack.data = { ...ack.data, operationId: body.operationId, acceptedRevision: body.revision };
      return new Response(JSON.stringify(ack));
    }
    if (String(url).endsWith("/operations/status")) {
      const status = JSON.parse(absent.response);
      status.data.operations[0].operationId = body.operationIds[0];
      return new Response(JSON.stringify(status));
    }
    return new Response(created.response);
  }));
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  try {
    render(<QueryClientProvider client={client}><MemoryRouter initialEntries={[`/thi/${data.attemptId}`]}><Routes>
      <Route path="/thi/:attemptId" element={<ExamRoute backendAttempt candidateId="outage-ui" />} />
    </Routes></MemoryRouter></QueryClientProvider>);
    await screen.findByText("Answers saved");
    await userEvent.click(screen.getByRole("button", { name: "Next" }));

    online = false;
    await userEvent.click(screen.getByRole("radio", { name: first.content }));
    // Said once and shown quietly in the top bar: not a problem dialog.
    await screen.findByText("Offline. Answers are kept on this device.");
    expect(screen.getByRole("status")).toHaveTextContent(/cannot be reached/);
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    // Past the old retry budget the student is still answering, and no recovery is asked of them.
    await new Promise(resolve => setTimeout(resolve, 2500));
    await userEvent.click(screen.getByRole("radio", { name: second.content }));
    expect(screen.getByRole("radio", { name: second.content })).toBeChecked();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Recover answers" })).not.toBeInTheDocument();

    online = true;
    expect(await screen.findByText("Answers saved", undefined, { timeout: 12_000 })).toBeInTheDocument();
    expect(delivered).toEqual([{ option: first.optionId, revision: 1 }, { option: second.optionId, revision: 2 }]);
    expect(globalThis.document.querySelector(`time[datetime="${data.deadlineAt}"]`)).toBeInTheDocument();
  } finally { client.clear(); }
}, 30_000);

it("keeps editing open and updates the displayed deadline when authoritativeDeadline extends mid-exam", async () => {
  const wire = cases.find(c => c.name === "single-created")!;
  const save = cases.find(c => c.name === "single-save")!;
  const data = JSON.parse(wire.response).data;
  const initialDeadline = Date.parse(data.deadlineAt);
  const extendedDeadline = initialDeadline + 15 * 60_000;
  const extendedIso = new Date(extendedDeadline).toISOString();
  const extendedSave = JSON.parse(save.response);
  extendedSave.data.deadlineAt = extendedIso;
  vi.spyOn(crypto, "randomUUID").mockReturnValue(extendedSave.data.operationId);
  vi.stubGlobal("fetch", vi.fn(async (_url, init) => new Response(init?.method === "PUT" ? JSON.stringify(extendedSave) : wire.response)));
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  try {
    const view = (deadline: number) => <QueryClientProvider client={client}><MemoryRouter initialEntries={[`/thi/${data.attemptId}`]}><Routes>
      <Route path="/thi/:attemptId" element={<ExamRoute backendAttempt candidateId="extended-ui" authoritativeDeadline={deadline} />} />
    </Routes></MemoryRouter></QueryClientProvider>;
    const rendered = render(view(initialDeadline));
    await screen.findByText("Answers saved");
    rendered.rerender(view(extendedDeadline));
    await waitFor(() => expect(globalThis.document.querySelector(`time[datetime="${extendedIso}"]`)).toBeInTheDocument());
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Next" }));
    const selectedId = JSON.parse(cases.find(c => c.name === "single-resumed")!.response).data.answers[0].answer.selectedOptionIds[0];
    const option = data.questions[0].options.find((o: { optionId: string }) => o.optionId === selectedId);
    await userEvent.click(screen.getByRole("radio", { name: option.content }));
    await screen.findByText("Answers saved");
  } finally { client.clear(); }
});

it("offers the player's contrast and text size without Language, and hides and shows the remaining time", async () => {
  const wire = cases.find(c => c.name === "single-resumed")!;
  const data = JSON.parse(wire.response).data;
  vi.stubGlobal("fetch", vi.fn(async () => new Response(wire.response)));
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const user = userEvent.setup();
  const root = document.documentElement;
  try {
    const view = render(<QueryClientProvider client={client}><MemoryRouter initialEntries={[`/thi/${data.attemptId}`]}><Routes>
      <Route path="/thi/:attemptId" element={<ExamRoute backendAttempt candidateId="student" authoritativeDeadline={Date.parse(data.deadlineAt)} />} />
    </Routes></MemoryRouter></QueryClientProvider>);
    await screen.findByText("Answers saved");
    const options = screen.getByRole("button", { name: "Open options" });
    await user.click(options);
    expect(screen.queryByRole("button", { name: "Language" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Text size" }));
    await user.click(screen.getByRole("radio", { name: "150%" }));
    expect(root.style.getPropertyValue("--text-scale")).toBe("1.5");
    await user.click(screen.getByRole("button", { name: "Back to options" }));
    await user.click(screen.getByRole("button", { name: "Contrast" }));
    await user.click(screen.getByRole("radio", { name: "Inverted" }));
    expect(root.dataset.contrast).toBe("inverted");
    await user.keyboard("{Escape}");
    await waitFor(() => expect(options).toHaveFocus());

    expect(screen.getByText("Time remaining")).toBeInTheDocument();
    await user.click(options);
    // The button's own pressed state says whether the time is hidden; the route adds no announcement of its own.
    const toggle = screen.getByRole("button", { name: "Hide or show remaining time" });
    expect(toggle).toHaveAttribute("aria-pressed", "false");
    await user.click(toggle);
    expect(screen.queryByText("Time remaining")).not.toBeInTheDocument();
    expect(toggle).toHaveAttribute("aria-pressed", "true");
    await user.click(toggle);
    expect(screen.getByText("Time remaining")).toBeInTheDocument();
    expect(toggle).toHaveAttribute("aria-pressed", "false");
    view.unmount();
    expect(root.dataset.contrast).toBeUndefined();
    expect(root.style.getPropertyValue("--text-scale")).toBe("");
  } finally { client.clear(); }
});
