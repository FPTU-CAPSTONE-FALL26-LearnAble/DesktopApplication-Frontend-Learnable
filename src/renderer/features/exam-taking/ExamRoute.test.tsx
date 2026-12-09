import "fake-indexeddb/auto";
import { afterEach, expect, it, vi } from "vitest";
import { a11ySettingsStore } from "@/features/a11y-profile";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { openScheduleAttempt } from "@/api/attempt";
import { ExamRoute } from "./ExamRoute";
import userEvent from "@testing-library/user-event";
import { serverClock } from "@/lib/time/serverClock";
import { openAttemptAnswers } from "./answers/openAttemptAnswers";
import { createBackendAnswerStorage } from "./answers/storage";
import type { SelectionAnswer, SubmissionRequest } from "@shared/domain/attempt";

// Activity logging has its own route test (ExamRoute.activity.test.tsx); here it would add requests these tests count.
vi.mock("./session/useActivityLog", () => ({ useActivityLog: () => ({ record() {}, end() {} }) }));
// The monitoring heartbeat has its own tests (monitoring/heartbeat.test.ts); here it would add requests these tests count.
vi.mock("./session/useMonitoringHeartbeat", () => ({ useMonitoringHeartbeat: () => {} }));
// Proctoring recording has its own tests (recording/recorder.test.ts); here it would add requests these tests count.
const recordingNotice = vi.hoisted(() => ({ current: undefined as undefined | ((notice: "started" | "resumed" | "unavailable" | "denied") => void) }));
vi.mock("./session/useProctoringRecording", () => ({
  useProctoringRecording: (...args: unknown[]) => { recordingNotice.current = args[5] as typeof recordingNotice.current; },
}));
declare const __ATTEMPT_PROVIDER_CASES__: { cases: { name: string; response: string; request: SubmissionRequest<SelectionAnswer> }[] };
const cases = __ATTEMPT_PROVIDER_CASES__.cases;
const clients: QueryClient[] = [];
afterEach(() => {
  cleanup(); for (const client of clients.splice(0)) client.clear();
  localStorage.clear(); vi.restoreAllMocks(); vi.unstubAllGlobals();
});
/** Renders the exam route at an attempt's address; `rerender` keeps the same providers, as a parent rerender does. */
function renderAt(attemptId: string, element: React.ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  clients.push(client);
  const tree = (route: React.ReactNode) => <QueryClientProvider client={client}><MemoryRouter initialEntries={[`/thi/${attemptId}`]}><Routes>
    <Route path="/thi/:attemptId" element={route} />
  </Routes></MemoryRouter></QueryClientProvider>;
  const view = render(tree(element));
  return { ...view, rerender: (route: React.ReactNode) => view.rerender(tree(route)) };
}

it.each([false, true])("reconciles the provider receipt and only asks main to confirm release for a protected attempt (%s)", async protectedAttempt => {
  const start = cases.find(c => c.name === "submission-start")!;
  const accepted = cases.find(c => c.name === "submission-accepted")!;
  const data = JSON.parse(start.response).data;
  const result = JSON.parse(accepted.response).data;
  const request = accepted.request;
  serverClock.sync(data.serverNow, Date.now(), Date.now());
  vi.spyOn(crypto, "randomUUID").mockReturnValueOnce(request.finalAnswers[0].operationId as ReturnType<typeof crypto.randomUUID>)
    .mockReturnValue(request.operationId as ReturnType<typeof crypto.randomUUID>);
  const confirmSubmission = vi.fn().mockResolvedValueOnce({ ok: false })
    .mockResolvedValue({ ok: true, state: { reason: "verified-submission" } });
  const emergencyExit = vi.fn();
  vi.stubGlobal("learnable", { lockdown: { confirmSubmission, emergencyExit } });
  const admission = protectedAttempt ? { schemaVersion: 2 as const, purpose: "exam-admission" as const,
    scheduleId: data.examScheduleId, enrollmentId: data.enrollmentId,
    attemptId: data.attemptId, sessionId: data.attemptId, examId: data.examScheduleId, candidateId: "submit-ui",
    policyId: "policy", policyVersion: 1, lockdownId: "lockdown", deviceChallenge: "a".repeat(64),
    policyChallenge: "b".repeat(64), deadline: Date.parse(data.deadlineAt), serverTime: 0, issuedAt: 0, expiresAt: 60000 } : undefined;
  const fetcher = vi.fn<typeof fetch>(async (_url, init) => {
    if (init?.method === "PUT") throw new TypeError("lost save response");
    if (String(_url).endsWith("/submit")) return new Response(accepted.response);
    return new Response(start.response);
  });
  vi.stubGlobal("fetch", fetcher);
  renderAt(data.attemptId, <ExamRoute candidateId="submit-ui" candidateName="Nguyen Minh Anh" candidateCode="SE182345"
    exam={{ name: "CSD201 Final Exam", id: "CSD201" }} room="AL-R302" seat="A12"
    admission={admission} afterSubmission={<p>Wait for check-out</p>} />);
  await screen.findByText("Answers saved");
  await userEvent.click(screen.getByRole("button", { name: "Next" }));
  const option = data.questions[0].options.find((o: { optionId: string }) => o.optionId === request.finalAnswers[0].answer.selectedOptionIds[0]);
  await userEvent.click(screen.getByRole("radio", { name: option.content }));
  await screen.findByRole("button", { name: "Recover answers" });
  await userEvent.click(screen.getByRole("button", { name: "Submit attempt" }));
  await userEvent.click(screen.getByRole("button", { name: "Confirm submission" }));
  if (protectedAttempt) {
    expect(await screen.findByRole("alert")).toHaveTextContent("Submission receipt could not be verified");
    expect(screen.queryByText("Submitted at")).not.toBeInTheDocument();
    expect(screen.queryByText("Nguyen Minh Anh")).not.toBeInTheDocument();
    // The next step waits for the release: a student still locked down cannot be told to leave.
    expect(screen.queryByText("Wait for check-out")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Retry verification" }));
    await screen.findByText("Submission receipt verified. Exam restrictions released.");
    expect(confirmSubmission).toHaveBeenCalledTimes(2);
    expect(confirmSubmission).toHaveBeenLastCalledWith({ requestId: expect.any(String), lockdownId: admission!.lockdownId });
    expect(fetcher.mock.calls.filter(([url]) => String(url).endsWith("/submit"))).toHaveLength(1);
  } else expect(confirmSubmission).not.toHaveBeenCalled();
  await screen.findByText("Submission confirmed. Editing is closed.");
  // The page's heading takes focus, so a screen reader lands on the result rather than on the closed player;
  // after a retried verification, focus stays on its outcome rather than dropping to the page.
  if (protectedAttempt) expect(screen.getByText("Submission receipt verified. Exam restrictions released.").parentElement).toHaveFocus();
  else expect(screen.getByRole("heading", { level: 1, name: "Exam submitted" })).toHaveFocus();
  expect(screen.queryByText(result.receipt.receiptId)).not.toBeInTheDocument();
  expect(screen.getByText("Nguyen Minh Anh")).toBeInTheDocument();
  expect(screen.getByText("SE182345")).toBeInTheDocument();
  expect(screen.getByText("CSD201 Final Exam")).toBeInTheDocument();
  expect(screen.getByText("CSD201")).toBeInTheDocument();
  expect(screen.getByText("AL-R302")).toBeInTheDocument();
  expect(screen.getByText("A12")).toBeInTheDocument();
  expect(screen.getByText("Submitted at")).toBeInTheDocument();
  expect(screen.getByText("Wait for check-out")).toBeInTheDocument();
  expect(screen.queryByRole("radio")).not.toBeInTheDocument();
  const sent = fetcher.mock.calls.find(([url]) => String(url).endsWith("/submit"))!;
  expect(JSON.parse(sent[1]?.body as string)).toEqual(request);
  expect(emergencyExit).not.toHaveBeenCalled();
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
  renderAt(data.attemptId, <ExamRoute candidateId="restarted-ui" authoritativeDeadline={Date.parse(data.deadlineAt)} />);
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
  renderAt(data.attemptId, <ExamRoute candidateId="recovery-ui" />);
  await screen.findByText("Answers saved");
  await userEvent.click(screen.getByRole("button", { name: "Next" }));
  await userEvent.click(screen.getAllByRole("radio")[0]);
  await screen.findByText("Submission confirmed. Editing is closed.", undefined, { timeout: 3000 });
  expect(screen.queryByRole("radio")).not.toBeInTheDocument();
  expect(fetcher).toHaveBeenCalledTimes(5);
});

it("shows a recoverable storage error, prevents an unsafe send, and retries the original selection", async () => {
  const wire = cases.find(c => c.name === "single-created")!;
  const save = cases.find(c => c.name === "single-save")!;
  const data = JSON.parse(wire.response).data;
  const ack = JSON.parse(save.response).data;
  vi.spyOn(crypto, "randomUUID").mockReturnValue(ack.operationId);
  const fetcher = vi.fn(async (_url, init) => new Response(init?.method === "PUT" ? save.response : wire.response));
  vi.stubGlobal("fetch", fetcher);
  renderAt(data.attemptId, <ExamRoute candidateId="student" />);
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
});

it("shows the student code and name in the header, never the internal candidate id", async () => {
  const wire = cases.find(c => c.name === "single-created")!;
  const data = JSON.parse(wire.response).data;
  vi.stubGlobal("fetch", vi.fn(async () => new Response(wire.response)));
  const { rerender } = renderAt(data.attemptId, <ExamRoute candidateId="internal-guid" candidateCode="SE1234" candidateName="Dinh Van Noi" />);
  expect(await screen.findByText("SE1234 - Dinh Van Noi")).toBeInTheDocument();
  // An exam service that does not send the code yet: the name alone, not the internal id.
  rerender(<ExamRoute candidateId="internal-guid" candidateName="Dinh Van Noi" />);
  expect(await screen.findByText("Dinh Van Noi")).toBeInTheDocument();
  expect(screen.queryByText(/internal-guid/)).not.toBeInTheDocument();
});

it("closes answering at the deadline behind a focused, named problem dialog", async () => {
  const wire = cases.find(c => c.name === "single-created")!;
  const data = JSON.parse(wire.response).data;
  vi.spyOn(serverClock, "now").mockReturnValue(Date.parse(data.deadlineAt));
  const fetcher = vi.fn(async () => new Response(wire.response));
  vi.stubGlobal("fetch", fetcher);
  renderAt(data.attemptId, <ExamRoute candidateId="student" />);
  // At the deadline the attempt is finalized; this fixture cannot confirm that, so the submission problem is what the
  // student is shown. "Time is up" comes first and is replaced by the submission problem once the status check fails.
  await waitFor(() => expect(screen.getByRole("alertdialog")).toHaveTextContent(/Submission is unconfirmed/));
  // The dialog itself holds focus, so a screen reader or Read aloud says its title and message.
  expect(screen.getByRole("alertdialog")).toHaveFocus();
  expect(screen.getByRole("alertdialog")).toHaveAccessibleName("Submission problem");
  expect(fetcher).toHaveBeenCalledTimes(2);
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
  renderAt(data.attemptId, <ExamRoute candidateId="expiry" />);
  await screen.findByText("Submission confirmed. Editing is closed.");
  expect(screen.queryByText(JSON.parse(finalized.response).data.receipt.receiptId)).not.toBeInTheDocument();
  expect(screen.getByText("Submitted at")).toBeInTheDocument();
  expect(fetcher).toHaveBeenCalledTimes(2);
  expect(fetcher.mock.calls.every(([, init]) => !init?.method || init.method === "GET")).toBe(true);
  expect(presentSubmission).not.toHaveBeenCalled();
  expect(emergencyExit).not.toHaveBeenCalled();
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
  const route = () => <ExamRoute knownAttempt={attempt} candidateId="student" />;
  const rendered = renderAt(data.attemptId, route());
  await screen.findByText("Answers saved");
  await userEvent.click(screen.getByRole("button", { name: "Next" }));
  const selectedId = JSON.parse(cases.find(c => c.name === "single-resumed")!.response).data.answers[0].answer.selectedOptionIds[0];
  const option = data.questions[0].options.find((o: { optionId: string }) => o.optionId === selectedId);
  await userEvent.click(screen.getByRole("radio", { name: option.content }));
  rendered.rerender(route());
  respond(new Response(save.response));
  await screen.findByText("Answers saved");
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  expect(fetcher).toHaveBeenCalledTimes(1);
});

it("rejects a malformed snapshot on recovery without falling through to legacy questions or writes", async () => {
  const wire = cases.find(c => c.name === "created")!;
  const envelope = JSON.parse(wire.response);
  envelope.data.questions[0].questionType = "Unknown";
  const fetcher = vi.fn(async () => new Response(JSON.stringify(envelope)));
  vi.stubGlobal("fetch", fetcher);
  renderAt(envelope.data.attemptId, <ExamRoute candidateId="student" />);
  expect(await screen.findByRole("alert")).toHaveTextContent("Unable to load a valid exam attempt");
  expect(fetcher).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole("radio")).not.toBeInTheDocument();
});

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
  const route = (deadline: number) => <ExamRoute candidateId="extended-ui" authoritativeDeadline={deadline} />;
  const rendered = renderAt(data.attemptId, route(initialDeadline));
  await screen.findByText("Answers saved");
  rendered.rerender(route(extendedDeadline));
  await waitFor(() => expect(globalThis.document.querySelector(`time[datetime="${extendedIso}"]`)).toBeInTheDocument());
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Next" }));
  const selectedId = JSON.parse(cases.find(c => c.name === "single-resumed")!.response).data.answers[0].answer.selectedOptionIds[0];
  const option = data.questions[0].options.find((o: { optionId: string }) => o.optionId === selectedId);
  await userEvent.click(screen.getByRole("radio", { name: option.content }));
  await screen.findByText("Answers saved");
});

it("offers the app's colour theme and the player's text size without Language, and hides and shows the remaining time", async () => {
  const wire = cases.find(c => c.name === "single-resumed")!;
  const data = JSON.parse(wire.response).data;
  vi.stubGlobal("fetch", vi.fn(async () => new Response(wire.response)));
  const user = userEvent.setup();
  const root = document.documentElement;
  const view = renderAt(data.attemptId, <ExamRoute candidateId="student" authoritativeDeadline={Date.parse(data.deadlineAt)} />);
  await screen.findByText("Answers saved");
  const options = screen.getByRole("button", { name: "Open options" });
  await user.click(options);
  expect(screen.queryByRole("button", { name: "Language" })).not.toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Text size" }));
  await user.click(screen.getByRole("radio", { name: "150%" }));
  expect(root.style.getPropertyValue("--text-scale")).toBe("1.5");
  await user.click(screen.getByRole("button", { name: "Back to options" }));
  await user.click(screen.getByRole("button", { name: "Contrast" }));
  await user.click(screen.getByRole("radio", { name: "Dark" }));
  // Contrast is the app's own theme, so the choice outlives the exam.
  expect(a11ySettingsStore.getState().theme).toBe("dark");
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
  expect(a11ySettingsStore.getState().theme).toBe("dark");
  expect(root.style.getPropertyValue("--text-scale")).toBe("");
  a11ySettingsStore.getState().set({ theme: "default" });
});

it("toggles flagged questions, keeps them and the open question across a restart, and clears both on submission", async () => {
  const start = cases.find(c => c.name === "submission-start")!;
  const accepted = cases.find(c => c.name === "submission-accepted")!;
  const data = JSON.parse(start.response).data;
  serverClock.sync(data.serverNow, Date.now(), Date.now());
  vi.spyOn(crypto, "randomUUID").mockReturnValue(accepted.request.operationId as ReturnType<typeof crypto.randomUUID>);
  const acceptedPayload = JSON.parse(accepted.response);
  acceptedPayload.data.finalAnswerResults = [];
  const fetcher = vi.fn<typeof fetch>(async (url) => {
    if (String(url).endsWith("/submit")) return new Response(JSON.stringify(acceptedPayload));
    return new Response(start.response);
  });
  vi.stubGlobal("fetch", fetcher);
  const user = userEvent.setup();

  const first = renderAt(data.attemptId, <ExamRoute candidateId="flag-ui" />);
  await screen.findByText("Answers saved");
  await user.click(screen.getByRole("button", { name: "Next" }));
  const flag = screen.getByRole("button", { name: "Flag" });
  expect(flag).toHaveAttribute("aria-pressed", "false");
  await user.click(flag);
  expect(flag).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByText(/1 flagged/)).toBeInTheDocument();
  first.unmount();

  // Reopening the same attempt restores the flagged state, on the question the student was on, not the briefing.
  renderAt(data.attemptId, <ExamRoute candidateId="flag-ui" />);
  await screen.findByText("Answers saved");
  expect(screen.getByText(/1 flagged/)).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Start question 1" })).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: /^Flag/ })).toHaveAttribute("aria-pressed", "true");

  // Submitting clears the stored flags for this attempt.
  await user.click(screen.getByRole("button", { name: "Review and submit" }));
  await user.click(screen.getAllByRole("button", { name: "Finish & submit" })[0]);
  await user.click(screen.getByRole("button", { name: "Confirm submission" }));
  await screen.findByText("Submission confirmed. Editing is closed.");
  expect(localStorage.getItem(`learnable.exam.flag-ui.${data.attemptId}.flags`)).toBeNull();
  expect(localStorage.getItem(`learnable.exam.flag-ui.${data.attemptId}.position`)).toBeNull();
});

it("shows a non-blocking banner when the proctoring camera fails during the exam and updates when it recovers", async () => {
  const wire = cases.find(c => c.name === "single-created")!;
  const data = JSON.parse(wire.response).data;
  vi.stubGlobal("fetch", vi.fn(async () => new Response(wire.response)));
  renderAt(data.attemptId, <ExamRoute candidateId="camera-banner" authoritativeDeadline={Date.parse(data.deadlineAt)} />);
  await screen.findByText("Answers saved");

  expect(screen.queryByRole("group", { name: "Attention" })).not.toBeInTheDocument();

  act(() => recordingNotice.current?.("unavailable"));
  const warning = screen.getByRole("group", { name: "Attention" });
  expect(warning).toHaveTextContent(/Camera recording has stopped because the camera is not available/);
  // Editing stays open while the camera banner is shown.
  expect(screen.getByRole("button", { name: "Next" })).toBeEnabled();

  act(() => recordingNotice.current?.("resumed"));
  expect(screen.queryByRole("group", { name: "Attention" })).not.toBeInTheDocument();
  expect(screen.getByRole("group", { name: "Done" })).toHaveTextContent(/The camera is working again/);
});
