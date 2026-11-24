import "fake-indexeddb/auto";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { AttemptSnapshot, SelectionAnswer, SubmissionRequest } from "@shared/domain/attempt";
import { serverClock } from "@/lib/time/serverClock";
import { openAttemptAnswers } from "./attemptAnswers";
import { openBackendSubmission } from "./backendSubmission";
import { createBackendSubmissionStorage } from "../persistence/backendSubmissionStorage";
import { createBackendAnswerStorage } from "../persistence/backendAnswerStorage";

declare const __ATTEMPT_PROVIDER_CASES__: { cases: { name: string; response: string; request: SubmissionRequest<SelectionAnswer> }[] };
const wire = (name: string) => __ATTEMPT_PROVIDER_CASES__.cases.find(c => c.name === name)!;
const snapshot = () => JSON.parse(wire("submission-start").response).data as AttemptSnapshot;
beforeEach(() => serverClock.sync(snapshot().serverNow, Date.now(), Date.now()));
afterEach(() => { localStorage.clear(); vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

it("recovers the existing receipt when a new save triggers deadline finalization, preserving the unapplied selection", async () => {
  const data = JSON.parse(wire("single-conflict-snapshot").response).data as AttemptSnapshot;
  serverClock.sync(data.serverNow, Date.now(), Date.now());
  const rejected = wire("single-deadline-rejected");
  const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(new Response(rejected.response, { status: 409 }))
    .mockResolvedValue(new Response(wire("single-finalized").response));
  vi.stubGlobal("fetch", fetcher);
  const answers = await openAttemptAnswers(data, "deadline");
  const controller = openBackendSubmission(data, "deadline", answers);
  const question = data.questions[0], lateOption = question.options[2].optionId;
  answers.select(question.attemptQuestionId, lateOption);
  try {
    await vi.waitFor(() => expect(controller.getState().phase).toBe("submitted"));
    expect(controller.getState().receipt).toEqual(JSON.parse(wire("single-finalized").response).data.receipt);
    const retained = createBackendAnswerStorage("deadline", data.attemptId).read()!.questions[0];
    expect(retained.accepted.revision).toBe(2);
    expect(retained.accepted.selectedOptionIds).toEqual([data.answers[0].answer.selectedOptionIds![0]]);
    expect(retained.draft?.selectedOptionIds).toEqual([lateOption]);
    expect(retained.pending?.answer).toMatchObject({ selectedOptionIds: [lateOption] });
    expect(controller.canEdit).toBe(false);
    expect(fetcher.mock.calls.map(([url, init]) => [String(url), init?.method ?? "GET"])).toEqual([
      [`/api/v1/exam-attempts/${data.attemptId}/answers/${question.attemptQuestionId}`, "PUT"],
      [`/api/v1/exam-attempts/${data.attemptId}`, "GET"],
    ]);
  } finally { controller.close(); answers.close(); }
});

async function pendingAnswers(candidate = "student", name = "submission-accepted") {
  const data = snapshot(), final = wire(name).request.finalAnswers[0];
  vi.spyOn(crypto, "randomUUID").mockReturnValue(final.operationId as ReturnType<typeof crypto.randomUUID>);
  const fetcher = vi.fn<typeof fetch>().mockRejectedValue(new TypeError("offline"));
  vi.stubGlobal("fetch", fetcher);
  const answers = await openAttemptAnswers(data, candidate);
  answers.select(final.attemptQuestionId, final.answer.selectedOptionIds[0]);
  await vi.waitFor(() => expect(answers.getState().status).toBe("offline"));
  return { answers, fetcher, data };
}

it("accepts the original save acknowledgement replayed after deadline and retrieves the existing receipt", async () => {
  const data = JSON.parse(wire("single-resumed").response).data as AttemptSnapshot;
  serverClock.sync(data.serverNow, Date.now(), Date.now());
  const replay = wire("single-deadline-accepted-replay");
  const ack = JSON.parse(replay.response).data;
  vi.spyOn(crypto, "randomUUID").mockReturnValue(ack.operationId);
  const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(new Response(replay.response))
    .mockResolvedValue(new Response(wire("single-finalized").response));
  vi.stubGlobal("fetch", fetcher);
  const answers = await openAttemptAnswers(data, "accepted-replay");
  const controller = openBackendSubmission(data, "accepted-replay", answers);
  answers.select(data.questions[0].attemptQuestionId, data.questions[0].options[0].optionId);
  try {
    await vi.waitFor(() => expect(controller.getState().phase).toBe("submitted"));
    expect(createBackendAnswerStorage("accepted-replay", data.attemptId).read()!.questions[0]).toMatchObject({
      accepted: { revision: 2, lastOperationId: ack.operationId }, pending: null, draft: null,
    });
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(fetcher.mock.calls[1][0]).toBe(`/api/v1/exam-attempts/${data.attemptId}`);
  } finally { controller.close(); answers.close(); }
});

it("recovers finalization by an earlier submission without posting another submission", async () => {
  const data = snapshot();
  const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(new Response(wire("submission-save-finalized").response, { status: 409 }))
    .mockResolvedValue(new Response(wire("submission-finalized").response));
  vi.stubGlobal("fetch", fetcher);
  const answers = await openAttemptAnswers(data, "earlier-submit");
  const controller = openBackendSubmission(data, "earlier-submit", answers);
  answers.select(data.questions[0].attemptQuestionId, data.questions[0].options[2].optionId);
  try {
    await vi.waitFor(() => expect(controller.getState().phase).toBe("submitted"));
    expect(controller.getState().receipt?.reason).toBe("Student");
    expect(fetcher.mock.calls.some(([url]) => String(url).endsWith("/submit"))).toBe(false);
    expect(createBackendAnswerStorage("earlier-submit", data.attemptId).read()!.questions[0].draft).not.toBeNull();
  } finally { controller.close(); answers.close(); }
});

it("recovers finalization while submission preparation is waiting for an in-flight save without creating a new submission", async () => {
  const data = snapshot();
  let respond!: (response: Response) => void;
  const fetcher = vi.fn<typeof fetch>().mockImplementationOnce(() => new Promise(resolve => { respond = resolve; }))
    .mockResolvedValue(new Response(wire("submission-finalized").response));
  vi.stubGlobal("fetch", fetcher);
  const answers = await openAttemptAnswers(data, "preparing-terminal");
  const controller = openBackendSubmission(data, "preparing-terminal", answers);
  answers.select(data.questions[0].attemptQuestionId, data.questions[0].options[2].optionId);
  await vi.waitFor(() => expect(fetcher).toHaveBeenCalledOnce());
  answers.select(data.questions[0].attemptQuestionId, data.questions[0].options[0].optionId);
  const preparing = controller.request();
  respond(new Response(wire("submission-save-finalized").response, { status: 409 }));
  try {
    await preparing;
    expect(controller.getState().phase).toBe("submitted");
    expect(fetcher.mock.calls.some(([url]) => String(url).endsWith("/submit"))).toBe(false);
    expect(createBackendSubmissionStorage("preparing-terminal", data).read()?.request).toBeNull();
  } finally { controller.close(); answers.close(); }
});

it("retains a failed successor write for storage retry while recovering a terminal receipt", async () => {
  const data = snapshot();
  let respond!: (response: Response) => void;
  const fetcher = vi.fn<typeof fetch>().mockImplementationOnce(() => new Promise(resolve => { respond = resolve; }))
    .mockResolvedValue(new Response(wire("submission-finalized").response));
  vi.stubGlobal("fetch", fetcher);
  const storage = createBackendAnswerStorage("failed-successor", data.attemptId), write = storage.write;
  const answers = await openAttemptAnswers(data, "failed-successor", storage);
  const controller = openBackendSubmission(data, "failed-successor", answers);
  answers.select(data.questions[0].attemptQuestionId, data.questions[0].options[2].optionId);
  await vi.waitFor(() => expect(fetcher).toHaveBeenCalledOnce());
  vi.spyOn(storage, "write").mockImplementationOnce(() => { throw new Error("disk full"); });
  const successor = data.questions[0].options[0].optionId;
  answers.select(data.questions[0].attemptQuestionId, successor);
  expect(answers.getState().status).toBe("storage-error");
  respond(new Response(wire("submission-save-finalized").response, { status: 409 }));
  try {
    await vi.waitFor(() => expect(controller.getState().phase).toBe("submitted"));
    expect(answers.getState().status).toBe("storage-error");
    vi.mocked(storage.write).mockImplementation(write);
    answers.retryStorage();
    expect(storage.read()!.questions[0].draft?.selectedOptionIds).toEqual([successor]);
    expect(storage.read()!.questions[0].accepted.revision).toBe(0);
    expect(fetcher).toHaveBeenCalledTimes(2);
  } finally { controller.close(); answers.close(); }
});

it("bounds unavailable status reads after a terminal save and recovers the same receipt on retry", async () => {
  const data = JSON.parse(wire("single-conflict-snapshot").response).data as AttemptSnapshot;
  serverClock.sync(data.serverNow, Date.now(), Date.now());
  const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(new Response(wire("single-deadline-rejected").response, { status: 409 }))
    .mockRejectedValue(new TypeError("offline"));
  vi.stubGlobal("fetch", fetcher);
  const answers = await openAttemptAnswers(data, "status-unavailable");
  const controller = openBackendSubmission(data, "status-unavailable", answers);
  vi.useFakeTimers();
  try {
    answers.select(data.questions[0].attemptQuestionId, data.questions[0].options[2].optionId);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(controller.getState().phase).toBe("recovery-required");
    expect(controller.canEdit).toBe(false);
    expect(fetcher.mock.calls.filter(([, init]) => init?.method === "PUT")).toHaveLength(1);
    expect(fetcher.mock.calls.filter(([, init]) => !init?.method)).toHaveLength(4);
    const journal = createBackendSubmissionStorage("status-unavailable", data).read();
    expect(journal).toMatchObject({ request: null, deadlineAt: data.deadlineAt, result: null });
    fetcher.mockResolvedValue(new Response(wire("single-finalized").response));
    await controller.retry();
    expect(controller.getState().phase).toBe("submitted");
    expect(createBackendSubmissionStorage("status-unavailable", data).read()?.recoveredReceipt).toEqual(controller.getState().receipt);
  } finally { controller.close(); answers.close(); }
});

it("retains the receipt recovery lock through persistence failure and restart without deleting late work", async () => {
  const data = JSON.parse(wire("single-conflict-snapshot").response).data as AttemptSnapshot;
  serverClock.sync(data.serverNow, Date.now(), Date.now());
  const storage = createBackendSubmissionStorage("receipt-disk-full", data), write = storage.write;
  vi.spyOn(storage, "write").mockImplementation(record => {
    if (record.recoveredReceipt) throw new Error("disk full");
    write(record);
  });
  const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(new Response(wire("single-deadline-rejected").response, { status: 409 }))
    .mockResolvedValue(new Response(wire("single-finalized").response));
  vi.stubGlobal("fetch", fetcher);
  const answers = await openAttemptAnswers(data, "receipt-disk-full");
  const controller = openBackendSubmission(data, "receipt-disk-full", answers, storage);
  answers.select(data.questions[0].attemptQuestionId, data.questions[0].options[2].optionId);
  await vi.waitFor(() => expect(controller.getState().phase).toBe("storage-error"));
  const retained = createBackendAnswerStorage("receipt-disk-full", data.attemptId).read();
  expect(controller.canEdit).toBe(false);
  expect(storage.read()).toMatchObject({ request: null, result: null });
  vi.mocked(storage.write).mockImplementation(write);
  await controller.retry();
  expect(controller.getState().phase).toBe("submitted");
  expect(fetcher).toHaveBeenCalledTimes(2);
  controller.close(); answers.close();
  const finalized = JSON.parse(wire("single-finalized").response).data as AttemptSnapshot;
  const restoredAnswers = await openAttemptAnswers(finalized, "receipt-disk-full", undefined, false);
  const restored = openBackendSubmission(finalized, "receipt-disk-full", restoredAnswers);
  try {
    expect(restored.getState().receipt).toEqual(finalized.receipt);
    expect(restored.canEdit).toBe(false);
    expect(createBackendAnswerStorage("receipt-disk-full", data.attemptId).read()).toEqual(retained);
    expect(fetcher).toHaveBeenCalledTimes(2);
  } finally { restored.close(); restoredAnswers.close(); }
});

it.each(["submission-accepted", "submission-not-applied"])("durably submits pending operations and retains provider %s outcomes without clearing unapplied answers", async name => {
  const { answers, fetcher, data } = await pendingAnswers("student", name);
  const provider = wire(name), result = JSON.parse(provider.response).data;
  vi.mocked(crypto.randomUUID).mockReturnValue(provider.request.operationId as ReturnType<typeof crypto.randomUUID>);
  const storage = createBackendSubmissionStorage("student", data);
  const controller = openBackendSubmission(data, "student", answers, storage);
  fetcher.mockImplementation(async (_url, init) => {
    expect(storage.read()?.request).toEqual(provider.request);
    expect(controller.canEdit).toBe(false);
    expect(JSON.parse(init?.body as string)).toEqual(provider.request);
    return new Response(provider.response);
  });
  await controller.request();
  expect(controller.getState()).toMatchObject({ phase: "submitted", result });
  expect(storage.read()?.result).toEqual(result);
  const retained = createBackendAnswerStorage("student", data.attemptId).read()!;
  expect(retained.questions[0].accepted.revision).toBe(0);
  expect(retained.questions[0].pending?.operationId).toBe(provider.request.finalAnswers[0].operationId);
  answers.select(data.questions[0].attemptQuestionId, data.questions[0].options[0].optionId);
  expect(createBackendAnswerStorage("student", data.attemptId).read()).toEqual(retained);
  controller.close(); answers.close();
});

it("recovers a lost response after restart by checking operation and attempt then replaying exactly the recorded request", async () => {
  const { answers, fetcher, data } = await pendingAnswers();
  const provider = wire("submission-accepted");
  vi.mocked(crypto.randomUUID).mockReturnValue(provider.request.operationId as ReturnType<typeof crypto.randomUUID>);
  const first = openBackendSubmission(data, "student", answers);
  await first.request();
  expect(first.getState().phase).toBe("recovery-required");
  first.close(); answers.close();
  const fresh = JSON.parse(wire("submission-finalized").response).data as AttemptSnapshot;
  const restoredAnswers = await openAttemptAnswers(fresh, "student", undefined, false);
  const restored = openBackendSubmission(fresh, "student", restoredAnswers);
  fetcher.mockReset().mockResolvedValueOnce(new Response(wire("submission-operation-accepted").response))
    .mockResolvedValueOnce(new Response(wire("submission-finalized").response))
    .mockResolvedValueOnce(new Response(wire("submission-replay").response));
  expect(restored.canEdit).toBe(false);
  await restored.retry();
  expect(restored.getState()).toMatchObject({ phase: "submitted", result: JSON.parse(wire("submission-replay").response).data });
  expect(fetcher.mock.calls.map(([url]) => url)).toEqual([
    `/api/v1/exam-attempts/${data.attemptId}/operations/status`, `/api/v1/exam-attempts/${data.attemptId}`, `/api/v1/exam-attempts/${data.attemptId}/submit`,
  ]);
  expect(JSON.parse(fetcher.mock.calls[2][1]?.body as string)).toEqual(provider.request);
  restored.close(); restoredAnswers.close();
});

it("preserves the lock when receipt persistence fails and retries the same authoritative receipt", async () => {
  const { answers, fetcher, data } = await pendingAnswers();
  const provider = wire("submission-accepted");
  vi.mocked(crypto.randomUUID).mockReturnValue(provider.request.operationId as ReturnType<typeof crypto.randomUUID>);
  const storage = createBackendSubmissionStorage("student", data);
  const write = storage.write;
  vi.spyOn(storage, "write").mockImplementation(record => { if (record.result) throw new Error("disk full"); write(record); });
  fetcher.mockResolvedValue(new Response(provider.response));
  const controller = openBackendSubmission(data, "student", answers, storage);
  await controller.request();
  expect(controller.getState().phase).toBe("storage-error");
  expect(controller.canEdit).toBe(false);
  expect(storage.read()).toMatchObject({ request: provider.request, result: null });
  vi.mocked(storage.write).mockImplementation(write);
  await controller.retry();
  expect(controller.getState().phase).toBe("submitted");
  expect(fetcher).toHaveBeenCalledTimes(2); // One answer send and one submit; persistence retry sends nothing.
  controller.close(); answers.close();
});

it("never sends when request persistence fails and retains the submission lock", async () => {
  const data = snapshot();
  const answers = await openAttemptAnswers(data, "student", undefined, false);
  const storage = createBackendSubmissionStorage("student", data);
  vi.spyOn(storage, "write").mockImplementation(() => { throw new Error("disk full"); });
  const fetcher = vi.fn<typeof fetch>(); vi.stubGlobal("fetch", fetcher);
  const controller = openBackendSubmission(data, "student", answers, storage);
  await controller.request();
  expect(controller.getState().phase).toBe("storage-error");
  expect(fetcher).not.toHaveBeenCalled();
  expect(controller.canEdit).toBe(false);
  controller.close(); answers.close();
});

it("recovers an initial storage read failure without silently starting a submission", async () => {
  const data = snapshot();
  const answers = await openAttemptAnswers(data, "student", undefined, false);
  const storage = createBackendSubmissionStorage("student", data);
  vi.spyOn(storage, "read").mockImplementationOnce(() => { throw new Error("unavailable"); });
  const fetcher = vi.fn<typeof fetch>(); vi.stubGlobal("fetch", fetcher);
  const controller = openBackendSubmission(data, "student", answers, storage);
  expect(controller.getState().phase).toBe("storage-error");
  await controller.retry();
  expect(controller.getState().phase).toBe("editing");
  expect(controller.canEdit).toBe(true);
  expect(fetcher).not.toHaveBeenCalled();
  expect(storage.read()).toBeNull();
  controller.close(); answers.close();
});

it("does not replay when operation status is unavailable, and bounds automatic recovery", async () => {
  const { answers, fetcher, data } = await pendingAnswers();
  const provider = wire("submission-accepted");
  vi.mocked(crypto.randomUUID).mockReturnValue(provider.request.operationId as ReturnType<typeof crypto.randomUUID>);
  const controller = openBackendSubmission(data, "student", answers);
  vi.useFakeTimers();
  await controller.request();
  fetcher.mockClear();
  await vi.advanceTimersByTimeAsync(60_000);
  expect(fetcher).toHaveBeenCalledTimes(3);
  expect(fetcher.mock.calls.every(([url]) => String(url).endsWith("/operations/status"))).toBe(true);
  expect(controller.getState().phase).toBe("recovery-required");
  controller.close(); answers.close();
});

it.each(["lost-before-acceptance", "malformed-receipt"])("reconciles %s before replaying the original body", async failure => {
  const { answers, fetcher, data } = await pendingAnswers();
  const provider = wire("submission-accepted");
  vi.mocked(crypto.randomUUID).mockReturnValue(provider.request.operationId as ReturnType<typeof crypto.randomUUID>);
  if (failure === "malformed-receipt") {
    const malformed = JSON.parse(provider.response);
    malformed.data.finalAnswerResults = [];
    fetcher.mockResolvedValueOnce(new Response(JSON.stringify(malformed)));
  }
  const controller = openBackendSubmission(data, "student", answers);
  await controller.request();
  expect(controller.getState().phase).toBe("recovery-required");
  expect(controller.canEdit).toBe(false);
  fetcher.mockClear().mockResolvedValueOnce(new Response(wire("submission-operation-before-send").response))
    .mockResolvedValueOnce(new Response(wire("submission-start").response))
    .mockResolvedValueOnce(new Response(provider.response));
  await controller.retry();
  expect(controller.getState().phase).toBe("submitted");
  expect(JSON.parse(fetcher.mock.calls[2][1]?.body as string)).toEqual(provider.request);
  controller.close(); answers.close();
});

it("does not omit a newer edit while waiting for an uncertain predecessor save", async () => {
  const data = JSON.parse(wire("single-created").response).data as AttemptSnapshot;
  serverClock.sync(data.serverNow, Date.now(), Date.now());
  const first = JSON.parse(wire("single-save").response).data;
  const second = JSON.parse(wire("single-save-successor").response).data;
  const firstOption = JSON.parse(wire("single-resumed").response).data.answers[0].answer.selectedOptionIds[0];
  const secondOption = JSON.parse(wire("single-conflict-snapshot").response).data.answers[0].answer.selectedOptionIds[0];
  vi.spyOn(crypto, "randomUUID").mockReturnValue(first.operationId);
  let reject!: (error: Error) => void;
  const fetcher = vi.fn<typeof fetch>(() => new Promise((_resolve, fail) => { reject = fail; }));
  vi.stubGlobal("fetch", fetcher);
  const answers = await openAttemptAnswers(data, "student");
  answers.select(first.attemptQuestionId, firstOption);
  await vi.waitFor(() => expect(fetcher).toHaveBeenCalledOnce());
  answers.select(first.attemptQuestionId, secondOption);
  const controller = openBackendSubmission(data, "student", answers);
  const submitting = controller.request();
  expect(controller.canEdit).toBe(false);
  reject(new TypeError("lost"));
  await submitting;
  expect(controller.getState().phase).toBe("recovery-required");
  expect(createBackendSubmissionStorage("student", data).read()).toBeNull();
  expect(createBackendAnswerStorage("student", data.attemptId).read()?.questions[0].draft?.editId).toBe(2);
  expect(fetcher).toHaveBeenCalledOnce();
  vi.mocked(crypto.randomUUID).mockReturnValue(second.operationId);
  fetcher.mockResolvedValueOnce(new Response(wire("single-operation-absent").response))
    .mockResolvedValueOnce(new Response(wire("single-created").response))
    .mockResolvedValueOnce(new Response(wire("single-save").response))
    .mockResolvedValueOnce(new Response(wire("single-save-successor").response));
  answers.recover();
  await vi.waitFor(() => expect(answers.getState().status).toBe("saved"));
  const submit = wire("single-submission-empty");
  vi.mocked(crypto.randomUUID).mockReturnValue(submit.request.operationId as ReturnType<typeof crypto.randomUUID>);
  fetcher.mockResolvedValueOnce(new Response(submit.response));
  await controller.retry();
  expect(controller.getState().phase).toBe("submitted");
  expect(JSON.parse(fetcher.mock.calls.at(-1)![1]?.body as string)).toEqual(submit.request);
  expect(answers.getState().answers[first.attemptQuestionId]).toBe(secondOption);
  controller.close(); answers.close();
});

it("rejects a replay receipt that contradicts the authoritative receipt just reconciled", async () => {
  const { answers, fetcher, data } = await pendingAnswers();
  const provider = wire("submission-accepted");
  vi.mocked(crypto.randomUUID).mockReturnValue(provider.request.operationId as ReturnType<typeof crypto.randomUUID>);
  const controller = openBackendSubmission(data, "student", answers);
  await controller.request();
  const changed = JSON.parse(wire("submission-replay").response);
  changed.data.receipt.receiptId = crypto.randomUUID();
  fetcher.mockResolvedValueOnce(new Response(wire("submission-operation-accepted").response))
    .mockResolvedValueOnce(new Response(wire("submission-finalized").response))
    .mockResolvedValueOnce(new Response(JSON.stringify(changed)));
  await controller.retry();
  expect(controller.getState().phase).toBe("recovery-required");
  expect(createBackendSubmissionStorage("student", data).read()?.result).toBeNull();
  controller.close(); answers.close();
});

it("submits with an extended deadline granted during the attempt", async () => {
  const data = snapshot();
  const extendedDeadline = new Date(Date.parse(data.deadlineAt) + 15 * 60_000).toISOString();
  const provider = wire("submission-empty");
  const accepted = JSON.parse(provider.response);
  accepted.data.receipt.deadlineAt = extendedDeadline;
  vi.spyOn(crypto, "randomUUID").mockReturnValue(provider.request.operationId as ReturnType<typeof crypto.randomUUID>);
  const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(new Response(JSON.stringify(accepted)));
  vi.stubGlobal("fetch", fetcher);
  const answers = await openAttemptAnswers(data, "extended-submit");
  answers.extendDeadline(extendedDeadline);
  const controller = openBackendSubmission(data, "extended-submit", answers);
  await controller.request();
  expect(controller.getState().phase).toBe("submitted");
  expect(controller.getState().receipt?.deadlineAt).toBe(extendedDeadline);
  expect(createBackendSubmissionStorage("extended-submit", data, undefined, () => extendedDeadline).read()?.deadlineAt).toBe(extendedDeadline);
  controller.close(); answers.close();
});
