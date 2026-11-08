import "fake-indexeddb/auto";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { AttemptSnapshot, SubmissionRequest } from "@shared/domain/attempt";
import { serverClock } from "@/lib/time/serverClock";
import { openAttemptAnswers } from "./attemptAnswers";
import { openBackendSubmission } from "./backendSubmission";
import { createBackendSubmissionStorage } from "../persistence/backendSubmissionStorage";
import { createBackendAnswerStorage } from "../persistence/backendAnswerStorage";

declare const __ATTEMPT_PROVIDER_CASES__: { cases: { name: string; response: string; request: SubmissionRequest }[] };
const wire = (name: string) => __ATTEMPT_PROVIDER_CASES__.cases.find(c => c.name === name)!;
const snapshot = () => JSON.parse(wire("submission-start").response).data as AttemptSnapshot;
beforeEach(() => serverClock.sync(snapshot().serverNow, Date.now(), Date.now()));
afterEach(() => { localStorage.clear(); vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

async function pendingAnswers(candidate = "student", name = "submission-accepted") {
  const data = snapshot(), final = wire(name).request.finalAnswers[0];
  vi.spyOn(crypto, "randomUUID").mockReturnValue(final.operationId as ReturnType<typeof crypto.randomUUID>);
  const fetcher = vi.fn<typeof fetch>().mockRejectedValue(new TypeError("offline"));
  vi.stubGlobal("fetch", fetcher);
  const answers = await openAttemptAnswers(data, candidate);
  answers.select(final.attemptQuestionId, final.answer.selectedOptionIds[0]);
  await vi.waitFor(() => expect(answers.getState().status).toBe("recovery-required"));
  return { answers, fetcher, data };
}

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
