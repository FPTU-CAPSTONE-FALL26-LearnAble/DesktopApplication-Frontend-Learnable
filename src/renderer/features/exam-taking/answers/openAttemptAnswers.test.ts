import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { openAttemptAnswers } from "./openAttemptAnswers";
import { submissionRequestSchema } from "@shared/contracts/attempt";
import { createBackendAnswerStorage } from "./storage";
import type { AttemptSnapshot, SubmissionRequest } from "@shared/domain/attempt";
import { openAnswerStorage } from "@/lib/autosave/answerStorage";
import { serverClock } from "@/lib/time/serverClock";

declare const __ATTEMPT_PROVIDER_CASES__: { cases: { name: string; response: string; request: { operationId: `${string}-${string}-${string}-${string}-${string}`; answer: { selectedOptionIds: string[] } } }[] };
const cases = __ATTEMPT_PROVIDER_CASES__.cases;
const wire = (name: string) => cases.find(c => c.name === name)!;
const snapshot = () => JSON.parse(wire("single-created").response).data as AttemptSnapshot;
beforeEach(() => {
  vi.stubGlobal("indexedDB", new IDBFactory());
  serverClock.sync(snapshot().serverNow, Date.now(), Date.now());
});
afterEach(() => { vi.useRealTimers(); localStorage.clear(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

it("hydrates a stale journal from accepted server answers before allowing editing", async () => {
  const data = snapshot();
  const original = await openAttemptAnswers(data, "stale-startup");
  original.close();
  const resumed = JSON.parse(wire("single-resumed").response).data as AttemptSnapshot;
  const fetcher = vi.fn<typeof fetch>();
  vi.stubGlobal("fetch", fetcher);
  const restored = await openAttemptAnswers(resumed, "stale-startup");
  expect(restored.getState()).toEqual({ status: "saved", answers: {
    [resumed.questions[0].attemptQuestionId]: resumed.answers[0].answer.selectedOptionIds![0],
  } });
  expect(createBackendAnswerStorage("stale-startup", data.attemptId).read()?.questions[0].accepted.revision).toBe(1);
  expect(fetcher).not.toHaveBeenCalled();
  restored.close();
});

it("reconciles an accepted pending operation on startup without duplicating its save", async () => {
  const data = snapshot(), first = wire("single-save");
  vi.spyOn(crypto, "randomUUID").mockReturnValue(first.request.operationId);
  const fetcher = vi.fn<typeof fetch>().mockRejectedValueOnce(new TypeError("lost"));
  vi.stubGlobal("fetch", fetcher);
  const original = await openAttemptAnswers(data, "restart-accepted");
  original.select(data.questions[0].attemptQuestionId, first.request.answer.selectedOptionIds[0]);
  await vi.waitFor(() => expect(original.getState().status).toBe("offline"));
  original.close();
  fetcher.mockResolvedValueOnce(new Response(wire("single-operation-accepted").response))
    .mockResolvedValueOnce(new Response(wire("single-resumed").response));
  const restored = await openAttemptAnswers(data, "restart-accepted");
  expect(restored.getState().status).toBe("saved");
  expect(createBackendAnswerStorage("restart-accepted", data.attemptId).read()?.questions[0]).toMatchObject({
    accepted: { revision: 1 }, pending: null, draft: null,
  });
  restored.close();
  const repeated = await openAttemptAnswers(JSON.parse(wire("single-resumed").response).data, "restart-accepted");
  expect(repeated.getState().status).toBe("saved");
  expect(fetcher).toHaveBeenCalledTimes(3);
  repeated.close();
});

it.each(["option", "duplicate-question", "revision", "sequence"])("retains an invalid %s journal without sending it under a guessed association", async invalid => {
  const data = snapshot();
  const storage = createBackendAnswerStorage("invalid-startup", data.attemptId);
  const initial = await openAttemptAnswers(data, "invalid-startup", storage);
  initial.close();
  const record = storage.read()!;
  const question = record.questions[0];
  record.editSequence = 1;
  const draft = question.draft = { editId: 1, selectedOptionIds: [data.questions[0].options[0].optionId] };
  const pending = question.pending = { editId: 1, operationId: crypto.randomUUID(), baseRevision: 0, revision: 1,
    answer: { kind: "Single" as const, selectedOptionIds: [...draft.selectedOptionIds] } };
  if (invalid === "option") draft.selectedOptionIds[0] = pending.answer.selectedOptionIds[0] = crypto.randomUUID();
  if (invalid === "duplicate-question") record.questions.push(structuredClone(question));
  if (invalid === "revision") pending.revision = 5;
  if (invalid === "sequence") record.editSequence = 0;
  const raw = JSON.stringify(record);
  const key = `learnable.exam.answers.v1:${JSON.stringify(["invalid-startup", data.attemptId])}`;
  localStorage.setItem(key, raw);
  const fetcher = vi.fn<typeof fetch>();
  vi.stubGlobal("fetch", fetcher);
  const restored = await openAttemptAnswers(data, "invalid-startup", storage);
  expect(restored.getState().status).toBe("recovery-required");
  restored.recover();
  await new Promise(resolve => setTimeout(resolve, 10));
  expect(fetcher).not.toHaveBeenCalled();
  expect(localStorage.getItem(key)).toBe(raw);
  restored.close();
});

it("retries interrupted startup persistence without losing a newer draft or duplicating the accepted operation", async () => {
  const data = snapshot(), first = wire("single-save"), second = wire("single-save-successor");
  const candidate = "interrupted-startup";
  const storage = createBackendAnswerStorage(candidate, data.attemptId);
  const initial = await openAttemptAnswers(data, candidate, storage);
  initial.close();
  const record = storage.read()!;
  record.editSequence = 2;
  record.questions[0].draft = { editId: 2, selectedOptionIds: [second.request.answer.selectedOptionIds[0]] };
  record.questions[0].pending = { editId: 1, ...first.request, baseRevision: 0, revision: 1, answer: { kind: "Single", selectedOptionIds: first.request.answer.selectedOptionIds } };
  storage.write(record);
  const fetcher = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(new Response(wire("single-operation-accepted").response))
    .mockResolvedValueOnce(new Response(wire("single-resumed").response));
  vi.stubGlobal("fetch", fetcher);
  vi.spyOn(storage, "write").mockImplementationOnce(() => { throw new Error("interrupted"); });
  const interrupted = await openAttemptAnswers(data, candidate, storage, false);
  expect(interrupted.getState().status).toBe("storage-error");
  expect(storage.read()).toEqual(record);
  interrupted.close();
  fetcher.mockResolvedValueOnce(new Response(wire("single-operation-accepted").response))
    .mockResolvedValueOnce(new Response(wire("single-resumed").response))
    .mockResolvedValueOnce(new Response(second.response));
  const restored = await openAttemptAnswers(data, candidate, storage, false);
  expect(restored.getState().answers[data.questions[0].attemptQuestionId]).toBe(second.request.answer.selectedOptionIds[0]);
  expect(storage.read()?.questions[0]).toMatchObject({ accepted: { revision: 1 }, pending: null, draft: { editId: 2 } });
  expect(fetcher).toHaveBeenCalledTimes(4);
  vi.spyOn(crypto, "randomUUID").mockReturnValue(second.request.operationId);
  restored.setEditingAllowed(true);
  await vi.waitFor(() => expect(restored.getState().status).toBe("saved"));
  expect(JSON.parse(String(fetcher.mock.calls[4][1]?.body))).toEqual(second.request);
  restored.close();
});

it("discards an abandoned startup response instead of overwriting newer durable work", async () => {
  const data = snapshot(), first = wire("single-save");
  const storage = createBackendAnswerStorage("cancelled-startup", data.attemptId);
  const initial = await openAttemptAnswers(data, "cancelled-startup", storage);
  initial.close();
  const record = storage.read()!;
  record.editSequence = 1;
  record.questions[0].draft = { editId: 1, selectedOptionIds: [first.request.answer.selectedOptionIds[0]] };
  record.questions[0].pending = { editId: 1, ...first.request, baseRevision: 0, revision: 1,
    answer: { kind: "Single", selectedOptionIds: first.request.answer.selectedOptionIds } };
  storage.write(record);
  let respond!: (response: Response) => void;
  const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(new Response(wire("single-operation-accepted").response))
    .mockImplementationOnce(() => new Promise(resolve => { respond = resolve; }));
  vi.stubGlobal("fetch", fetcher);
  const opening = new AbortController();
  const pending = openAttemptAnswers(data, "cancelled-startup", storage, false, opening.signal);
  await vi.waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));
  opening.abort();
  record.editSequence = 2;
  record.questions[0].draft = { editId: 2, selectedOptionIds: [data.questions[0].options[1].optionId] };
  storage.write(record);
  respond(new Response(wire("single-resumed").response));
  (await pending).close();
  expect(storage.read()).toEqual(record);
  expect(fetcher).toHaveBeenCalledTimes(2);
});

it("retains an unsent selection over a newer server baseline until explicit confirmation", async () => {
  const data = snapshot();
  const storage = createBackendAnswerStorage("draft-startup", data.attemptId);
  const initial = await openAttemptAnswers(data, "draft-startup", storage);
  initial.close();
  const record = storage.read()!;
  record.editSequence = 1;
  const optionId = data.questions[0].options[1].optionId;
  record.questions[0].draft = { editId: 1, selectedOptionIds: [optionId] };
  storage.write(record);
  const fetcher = vi.fn<typeof fetch>();
  vi.stubGlobal("fetch", fetcher);
  const restored = await openAttemptAnswers(JSON.parse(wire("single-resumed").response).data, "draft-startup", storage);
  expect(restored.getState()).toEqual({ status: "conflict", answers: { [data.questions[0].attemptQuestionId]: optionId } });
  expect(storage.read()?.questions[0]).toMatchObject({ accepted: { revision: 1 }, draft: { selectedOptionIds: [optionId] } });
  expect(fetcher).not.toHaveBeenCalled();
  restored.close();
});

it("recovers a lost accepted response and sends a newer edit only after learning the accepted revision", async () => {
  const data = snapshot();
  const first = wire("single-save"), second = wire("single-save-successor");
  vi.spyOn(crypto, "randomUUID").mockReturnValueOnce(first.request.operationId).mockReturnValueOnce(second.request.operationId);
  let resume!: (response: Response) => void;
  const fetcher = vi.fn<typeof fetch>().mockRejectedValueOnce(new TypeError("lost"))
    .mockResolvedValueOnce(new Response(wire("single-operation-accepted").response))
    .mockImplementationOnce(() => new Promise(resolve => { resume = resolve; }))
    .mockResolvedValueOnce(new Response(second.response));
  vi.stubGlobal("fetch", fetcher);
  const storage = createBackendAnswerStorage("recovery-student", data.attemptId);
  const attempt = await openAttemptAnswers(data, "recovery-student", storage);
  attempt.select(data.questions[0].attemptQuestionId, first.request.answer.selectedOptionIds[0]);
  // A lost response is an outage: answering continues while the outcome is checked.
  await vi.waitFor(() => expect(attempt.getState().status).toBe("offline"));
  attempt.recover();
  await vi.waitFor(() => expect(fetcher).toHaveBeenCalledTimes(3));
  attempt.select(data.questions[0].attemptQuestionId, second.request.answer.selectedOptionIds[0]);
  expect(fetcher).toHaveBeenCalledTimes(3);
  resume(new Response(wire("single-resumed").response));
  await vi.waitFor(() => expect(attempt.getState().status).toBe("saved"));
  expect(JSON.parse(String(fetcher.mock.calls[3][1]?.body))).toEqual(second.request);
  expect(storage.read()?.questions[0]).toMatchObject({ accepted: { revision: 2, selectedOptionIds: second.request.answer.selectedOptionIds }, pending: null, draft: null });
  attempt.close();
});

it("keeps answering through a full outage, keeps retrying by itself, and delivers every retained answer when the service returns", async () => {
  const data = snapshot(), question = data.questions[0];
  const [first, second] = question.options;
  // The exam service cannot be reached at all: every request fails before any answer comes back.
  let online = false;
  const puts: { option: string; revision: number }[] = [];
  let requests = 0;
  vi.stubGlobal("fetch", vi.fn<typeof fetch>(async (url, init) => {
    requests++;
    if (!online) throw new TypeError("lost");
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    if (init?.method === "PUT") {
      puts.push({ option: body.answer.selectedOptionIds[0], revision: body.revision });
      const ack = JSON.parse(wire("single-save").response);
      ack.data = { ...ack.data, operationId: body.operationId, acceptedRevision: body.revision };
      return new Response(JSON.stringify(ack));
    }
    if (String(url).endsWith("/operations/status")) {
      // Nothing sent during the outage reached the exam service.
      const absent = JSON.parse(wire("single-operation-absent").response);
      absent.data.operations[0].operationId = body.operationIds[0];
      return new Response(JSON.stringify(absent));
    }
    return new Response(wire("single-created").response);
  }));
  const attempt = await openAttemptAnswers(data, "full-outage");
  vi.useFakeTimers();
  attempt.select(question.attemptQuestionId, first.optionId);
  await vi.advanceTimersByTimeAsync(1);
  expect(attempt.getState().status).toBe("offline");

  // Well past the old retry budget: still retrying, and the student is still answering.
  await vi.advanceTimersByTimeAsync(60_000);
  const during = requests;
  await vi.advanceTimersByTimeAsync(30_000);
  expect(requests).toBeGreaterThan(during);
  attempt.select(question.attemptQuestionId, second.optionId);
  expect(attempt.getState()).toMatchObject({ status: "offline", answers: { [question.attemptQuestionId]: second.optionId } });

  online = true;
  await vi.advanceTimersByTimeAsync(15_000);
  expect(attempt.getState().status).toBe("saved");
  expect(puts).toEqual([{ option: first.optionId, revision: 1 }, { option: second.optionId, revision: 2 }]);
  attempt.close();
});

it("still bounds automatic retries for a failure that is not an outage, and recovers on request", async () => {
  const data = snapshot(), first = wire("single-save");
  vi.spyOn(crypto, "randomUUID").mockReturnValue(first.request.operationId);
  const puts: string[] = [];
  let healthy = false;
  vi.stubGlobal("fetch", vi.fn<typeof fetch>(async (url, init) => {
    if (init?.method === "PUT") {
      puts.push(String(init.body));
      // An answer that cannot be read is not an outage: the save may have landed.
      return healthy ? new Response(first.response) : new Response("{", { status: 200 });
    }
    return new Response(wire(String(url).endsWith("/operations/status") ? "single-operation-absent" : "single-created").response);
  }));
  const attempt = await openAttemptAnswers(data, "bounded-retry");
  vi.useFakeTimers();
  attempt.select(data.questions[0].attemptQuestionId, first.request.answer.selectedOptionIds[0]);
  await vi.advanceTimersByTimeAsync(20000);
  expect(puts).toHaveLength(4);
  expect(new Set(puts)).toEqual(new Set([JSON.stringify(first.request)]));
  expect(attempt.getState().status).toBe("recovery-required");
  healthy = true;
  attempt.recover();
  await vi.advanceTimersByTimeAsync(1);
  expect(attempt.getState().status).toBe("saved");
  attempt.close();
  vi.useRealTimers();
});

it("keeps a failed newer edit recoverable if reconciliation completes during its storage failure", async () => {
  const data = snapshot(), first = wire("single-save"), second = wire("single-save-successor");
  vi.spyOn(crypto, "randomUUID").mockReturnValueOnce(first.request.operationId).mockReturnValueOnce(second.request.operationId);
  let respond!: (response: Response) => void;
  const fetcher = vi.fn<typeof fetch>().mockRejectedValueOnce(new TypeError("lost"))
    .mockResolvedValueOnce(new Response(wire("single-operation-accepted").response))
    .mockImplementationOnce(() => new Promise(resolve => { respond = resolve; }))
    .mockResolvedValueOnce(new Response(second.response));
  vi.stubGlobal("fetch", fetcher);
  const storage = createBackendAnswerStorage("recovery-storage", data.attemptId);
  const attempt = await openAttemptAnswers(data, "recovery-storage", storage);
  attempt.select(data.questions[0].attemptQuestionId, first.request.answer.selectedOptionIds[0]);
  // A lost response is an outage: answering continues while the outcome is checked.
  await vi.waitFor(() => expect(attempt.getState().status).toBe("offline"));
  attempt.recover();
  await vi.waitFor(() => expect(fetcher).toHaveBeenCalledTimes(3));
  vi.spyOn(storage, "write").mockImplementationOnce(() => { throw new Error("disk full"); });
  attempt.select(data.questions[0].attemptQuestionId, second.request.answer.selectedOptionIds[0]);
  respond(new Response(wire("single-resumed").response));
  await new Promise(resolve => setTimeout(resolve, 20));
  expect(attempt.getState().status).toBe("storage-error");
  attempt.retryStorage();
  await vi.waitFor(() => expect(attempt.getState().status).toBe("saved"));
  expect(storage.read()?.questions[0].accepted.selectedOptionIds).toEqual(second.request.answer.selectedOptionIds);
  attempt.close();
});

it("recovers a conflict baseline without silently overwriting it, retaining the selection across restart", async () => {
  const data = snapshot(), first = wire("single-save"), conflict = wire("single-save-conflict");
  vi.spyOn(crypto, "randomUUID").mockReturnValue(first.request.operationId);
  const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(new Response(conflict.response, { status: 409 }))
    .mockResolvedValueOnce(new Response(wire("single-operation-absent").response))
    .mockResolvedValueOnce(new Response(wire("single-conflict-snapshot").response));
  vi.stubGlobal("fetch", fetcher);
  const storage = createBackendAnswerStorage("conflict-student", data.attemptId);
  const attempt = await openAttemptAnswers(data, "conflict-student", storage);
  attempt.select(data.questions[0].attemptQuestionId, first.request.answer.selectedOptionIds[0]);
  await vi.waitFor(() => expect(attempt.getState().status).toBe("recovery-required"));
  attempt.recover();
  await vi.waitFor(() => expect(attempt.getState().status).toBe("conflict"));
  expect(storage.read()?.questions[0]).toMatchObject({ accepted: { revision: 2 }, pending: { operationId: first.request.operationId } });
  expect(attempt.getState().answers[data.questions[0].attemptQuestionId]).toBe(first.request.answer.selectedOptionIds[0]);
  expect(fetcher).toHaveBeenCalledTimes(3);
  attempt.close();
  fetcher.mockResolvedValueOnce(new Response(wire("single-operation-absent").response))
    .mockResolvedValueOnce(new Response(wire("single-conflict-snapshot").response));
  const reopened = await openAttemptAnswers(data, "conflict-student", storage);
  await vi.waitFor(() => expect(reopened.getState().status).toBe("conflict"));
  vi.mocked(crypto.randomUUID).mockRestore();
  reopened.confirmConflict();
  await vi.waitFor(() => expect(fetcher).toHaveBeenCalledTimes(6));
  const request = JSON.parse(String(fetcher.mock.calls[5][1]?.body));
  expect(request).toMatchObject({ baseRevision: 2, revision: 3, answer: first.request.answer });
  expect(request.operationId).not.toBe(first.request.operationId);
  reopened.close();
});

it.each(["lookup-unavailable", "auth", "finalized"])("preserves pending work during %s recovery", async outcome => {
  const data = snapshot(), first = wire("single-save");
  vi.spyOn(crypto, "randomUUID").mockReturnValue(first.request.operationId);
  const fetcher = vi.fn<typeof fetch>().mockRejectedValueOnce(new TypeError("lost"));
  if (outcome === "auth") fetcher.mockResolvedValueOnce(new Response(null, { status: 401 })).mockResolvedValueOnce(new Response(null, { status: 401 }));
  else fetcher.mockRejectedValueOnce(new TypeError("lookup unavailable"))
    .mockResolvedValueOnce(new Response(wire(outcome === "finalized" ? "single-finalized" : "single-created").response));
  vi.stubGlobal("fetch", fetcher);
  const storage = createBackendAnswerStorage(outcome, data.attemptId);
  const attempt = await openAttemptAnswers(data, outcome, storage);
  attempt.select(data.questions[0].attemptQuestionId, first.request.answer.selectedOptionIds[0]);
  // A lost response is an outage: answering continues while the outcome is checked.
  await vi.waitFor(() => expect(attempt.getState().status).toBe("offline"));
  attempt.recover();
  await vi.waitFor(() => expect(fetcher).toHaveBeenCalledTimes(3));
  await vi.waitFor(() => expect(attempt.getState().status).toBe(outcome === "finalized" ? "finalized" : outcome === "auth" ? "auth-required" : "offline"));
  expect(storage.read()?.questions[0].pending?.operationId).toBe(first.request.operationId);
  expect(fetcher).toHaveBeenCalledTimes(3);
  attempt.select(data.questions[0].attemptQuestionId, data.questions[0].options[0].optionId);
  expect(fetcher).toHaveBeenCalledTimes(3);
  attempt.close();
});

it("respects suspended answering and the original deadline at the attempt boundary", async () => {
  const data = snapshot();
  const fetcher = vi.fn();
  vi.stubGlobal("fetch", fetcher);
  const attempt = await openAttemptAnswers(data, "student");
  attempt.setEditingAllowed(false);
  attempt.select(data.questions[0].attemptQuestionId, data.questions[0].options[0].optionId);
  expect(attempt.getState().answers).toEqual({});
  attempt.setEditingAllowed(true);
  vi.spyOn(serverClock, "now").mockReturnValue(Date.parse(data.deadlineAt));
  attempt.select(data.questions[0].attemptQuestionId, data.questions[0].options[0].optionId);
  expect(attempt.getState().answers).toEqual({});
  expect(fetcher).not.toHaveBeenCalled();
});

it("persists before sending and displays saved only after the matching provider acknowledgment", async () => {
  const data = snapshot();
  const saved = wire("single-save");
  vi.spyOn(crypto, "randomUUID").mockReturnValue(saved.request.operationId);
  const storage = createBackendAnswerStorage("student", data.attemptId);
  const fetcher = vi.fn(async () => {
    expect(storage.read()?.questions[0].pending?.operationId).toBe(saved.request.operationId);
    return new Response(saved.response);
  });
  vi.stubGlobal("fetch", fetcher);
  const attempt = await openAttemptAnswers(data, "student", storage);
  attempt.select(data.questions[0].attemptQuestionId, saved.request.answer.selectedOptionIds[0]);
  expect(attempt.getState().status).toBe("saving");
  await vi.waitFor(() => expect(attempt.getState().status).toBe("saved"));
  expect(storage.read()?.questions[0]).toMatchObject({ accepted: { revision: 1 }, pending: null, draft: null });
});

it("blocks unsafe sends on storage failure, retains existing data, and retries the same operation", async () => {
  const data = snapshot();
  const saved = wire("single-save");
  vi.spyOn(crypto, "randomUUID").mockReturnValue(saved.request.operationId);
  const storage = createBackendAnswerStorage("student", data.attemptId);
  const attempt = await openAttemptAnswers(data, "student", storage);
  const original = storage.read();
  const persist = vi.spyOn(storage, "write").mockImplementationOnce(() => { throw new Error("disk full"); });
  const fetcher = vi.fn<typeof fetch>(async () => new Response(saved.response));
  vi.stubGlobal("fetch", fetcher);
  attempt.select(data.questions[0].attemptQuestionId, saved.request.answer.selectedOptionIds[0]);
  expect(attempt.getState().status).toBe("storage-error");
  expect(fetcher).not.toHaveBeenCalled();
  expect(storage.read()).toEqual(original);
  attempt.retryStorage();
  await vi.waitFor(() => expect(attempt.getState().status).toBe("saved"));
  expect(persist.mock.calls[0][0].questions[0].pending?.operationId).toBe(saved.request.operationId);
  expect(JSON.parse(String(fetcher.mock.calls[0][1]?.body)).operationId).toBe(saved.request.operationId);
});

it.each(["lost", "malformed", "stale"])("retains a %s response operation durably pending across restart without replay", async outcome => {
  const data = JSON.parse(wire("single-resumed").response).data as AttemptSnapshot;
  const second = wire("single-save-successor");
  vi.spyOn(crypto, "randomUUID").mockReturnValue(second.request.operationId);
  const fetcher = vi.fn(async () => {
    if (outcome === "lost") throw new TypeError("response lost");
    return new Response(outcome === "stale" ? wire("single-save-stale-replay").response : "{}");
  });
  vi.stubGlobal("fetch", fetcher);
  const storage = createBackendAnswerStorage("student", data.attemptId);
  const attempt = await openAttemptAnswers(data, "student", storage);
  attempt.select(data.questions[0].attemptQuestionId, second.request.answer.selectedOptionIds[0]);
  // A lost response is an outage; an unreadable or stale one is not.
  await vi.waitFor(() => expect(attempt.getState().status).toBe(outcome === "lost" ? "offline" : "recovery-required"));
  const persisted = storage.read();
  expect(persisted?.questions[0]).toMatchObject({ accepted: { revision: 1 }, pending: { operationId: second.request.operationId, baseRevision: 1, revision: 2 } });
  attempt.close();
  const reopened = await openAttemptAnswers(data, "student", storage);
  // Reopened during the outage, nothing is safe to edit before the server check, which keeps retrying by itself.
  expect(reopened.getState().status).toBe(outcome === "lost" ? "hydrating" : "recovery-required");
  expect(storage.read()).toEqual(persisted);
  expect(fetcher).toHaveBeenCalledTimes(3);
  reopened.close();
});

it("restores accepted server selections and keeps another account and attempt separate", async () => {
  const data = JSON.parse(wire("single-resumed").response).data as AttemptSnapshot;
  const own = await openAttemptAnswers(data, "student");
  expect(own.getState().answers[data.questions[0].attemptQuestionId]).toBe(data.answers[0].answer.selectedOptionIds![0]);
  const other = await openAttemptAnswers({ ...data, answers: [] }, "other");
  expect(other.getState().answers).toEqual({});
  const next = await openAttemptAnswers({ ...data, attemptId: crypto.randomUUID(), answers: [] }, "student");
  expect(next.getState().answers).toEqual({});
});

it("retains legacy answers and blocks editing without guessing their numeric revisions", async () => {
  const data = snapshot();
  const legacy = await openAnswerStorage("student", data.attemptId);
  const row = { key: JSON.stringify(["student", data.attemptId, data.questions[0].attemptQuestionId]),
    candidateId: "student", sessionId: data.attemptId, questionId: data.questions[0].attemptQuestionId,
    optionId: data.questions[0].options[0].optionId, updatedAt: data.serverNow, revision: crypto.randomUUID(), synced: 0 as const };
  await legacy.put(row);
  const attempt = await openAttemptAnswers(data, "student");
  expect(attempt.getState().status).toBe("recovery-required");
  expect(await legacy.read()).toEqual([row]);
  legacy.close();
});

it("retains a pending operation when persisting its acknowledgment fails and retries storage without another send", async () => {
  const data = snapshot();
  // Keep this test isolated from the intentionally retained legacy record above.
  const candidate = "ack-storage-student";
  const first = wire("single-save");
  vi.spyOn(crypto, "randomUUID").mockReturnValue(first.request.operationId);
  const storage = createBackendAnswerStorage(candidate, data.attemptId);
  let respond!: (response: Response) => void;
  const fetcher = vi.fn(() => new Promise<Response>(resolve => { respond = resolve; }));
  vi.stubGlobal("fetch", fetcher);
  const attempt = await openAttemptAnswers(data, candidate, storage);
  attempt.select(data.questions[0].attemptQuestionId, first.request.answer.selectedOptionIds[0]);
  await vi.waitFor(() => expect(fetcher).toHaveBeenCalledTimes(1));
  vi.spyOn(storage, "write").mockImplementationOnce(() => { throw new Error("disk full"); });
  respond(new Response(first.response));
  await vi.waitFor(() => expect(attempt.getState().status).toBe("storage-error"));
  expect(storage.read()?.questions[0]).toMatchObject({ accepted: { revision: 0 }, pending: { operationId: first.request.operationId } });
  attempt.retryStorage();
  expect(attempt.getState().status).toBe("saved");
  expect(storage.read()?.questions[0]).toMatchObject({ accepted: { revision: 1 }, pending: null });
  expect(fetcher).toHaveBeenCalledTimes(1);
});

it("keeps a failed newer edit recoverable when the older acknowledgment arrives", async () => {
  const data = snapshot();
  const first = wire("single-save");
  const second = wire("single-save-successor");
  vi.spyOn(crypto, "randomUUID").mockReturnValueOnce(first.request.operationId).mockReturnValueOnce(second.request.operationId);
  let respond!: (response: Response) => void;
  const fetcher = vi.fn().mockImplementationOnce(() => new Promise<Response>(resolve => { respond = resolve; }))
    .mockImplementationOnce(async () => new Response(second.response));
  vi.stubGlobal("fetch", fetcher);
  const storage = createBackendAnswerStorage("student", data.attemptId);
  const attempt = await openAttemptAnswers(data, "student", storage);
  const questionId = data.questions[0].attemptQuestionId;
  attempt.select(questionId, first.request.answer.selectedOptionIds[0]);
  await vi.waitFor(() => expect(fetcher).toHaveBeenCalledTimes(1));
  vi.spyOn(storage, "write").mockImplementationOnce(() => { throw new Error("disk full"); });
  attempt.select(questionId, second.request.answer.selectedOptionIds[0]);
  respond(new Response(first.response));
  await new Promise(resolve => setTimeout(resolve, 20));
  expect(attempt.getState().status).toBe("storage-error");
  attempt.retryStorage();
  await vi.waitFor(() => expect(attempt.getState().status).toBe("saved"));
  expect(storage.read()?.questions[0].accepted).toMatchObject({ revision: 2, selectedOptionIds: second.request.answer.selectedOptionIds });
});

it("preserves the storage retry for a newer edit if the in-flight response is lost", async () => {
  const data = snapshot();
  const first = wire("single-save");
  const second = wire("single-save-successor");
  vi.spyOn(crypto, "randomUUID").mockReturnValue(first.request.operationId);
  let reject!: (reason: Error) => void;
  const fetcher = vi.fn(() => new Promise<Response>((_resolve, fail) => { reject = fail; }));
  vi.stubGlobal("fetch", fetcher);
  const storage = createBackendAnswerStorage("student", data.attemptId);
  const attempt = await openAttemptAnswers(data, "student", storage);
  attempt.select(data.questions[0].attemptQuestionId, first.request.answer.selectedOptionIds[0]);
  await vi.waitFor(() => expect(fetcher).toHaveBeenCalledTimes(1));
  vi.spyOn(storage, "write").mockImplementationOnce(() => { throw new Error("disk full"); });
  attempt.select(data.questions[0].attemptQuestionId, second.request.answer.selectedOptionIds[0]);
  reject(new TypeError("lost"));
  await new Promise(resolve => setTimeout(resolve, 20));
  expect(attempt.getState().status).toBe("storage-error");
  attempt.retryStorage();
  // The lost response is an outage: still uncertain, so nothing is sent, but answering is not locked.
  expect(attempt.getState().status).toBe("offline");
  expect(storage.read()?.questions[0]).toMatchObject({ pending: { operationId: first.request.operationId }, draft: { selectedOptionIds: second.request.answer.selectedOptionIds } });
  expect(fetcher).toHaveBeenCalledTimes(1);
  attempt.close();
});

it("keeps a newer edit pending and serializes its successor against the accepted revision", async () => {
  const data = snapshot();
  const first = wire("single-save");
  const second = wire("single-save-successor");
  vi.spyOn(crypto, "randomUUID").mockReturnValueOnce(first.request.operationId).mockReturnValueOnce(second.request.operationId);
  let respond!: (response: Response) => void;
  const fetcher = vi.fn().mockImplementationOnce(() => new Promise<Response>(resolve => { respond = resolve; }))
    .mockImplementationOnce(async () => new Response(second.response));
  vi.stubGlobal("fetch", fetcher);
  const storage = createBackendAnswerStorage("student", data.attemptId);
  const attempt = await openAttemptAnswers(data, "student", storage);
  const questionId = data.questions[0].attemptQuestionId;
  attempt.select(questionId, first.request.answer.selectedOptionIds[0]);
  await vi.waitFor(() => expect(fetcher).toHaveBeenCalledTimes(1));
  attempt.select(questionId, second.request.answer.selectedOptionIds[0]);
  expect(storage.read()?.questions[0].pending?.operationId).toBe(first.request.operationId);
  respond(new Response(first.response));
  await vi.waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));
  expect(JSON.parse(fetcher.mock.calls[1][1].body)).toEqual(second.request);
  await vi.waitFor(() => expect(attempt.getState().status).toBe("saved"));
  expect(attempt.getState().answers[questionId]).toBe(second.request.answer.selectedOptionIds[0]);
  expect(storage.read()?.questions[0].accepted.revision).toBe(2);
});

it("holds an answer the exam service did not act on while answering is suspended, and sends it when answering resumes", async () => {
  const data = snapshot(), first = wire("single-save");
  vi.spyOn(crypto, "randomUUID").mockReturnValue(first.request.operationId);
  // Main cannot renew the expired sign-in: the save is refused for expiry and never applied.
  let reachable = false;
  vi.stubGlobal("learnable", {
    readToken: async () => reachable ? "access-2" : "access-1", writeToken: vi.fn(), clearToken: vi.fn(),
    renewToken: async () => reachable ? { kind: "renewed", accessToken: "access-2" } : { kind: "unreachable" },
  });
  const puts: string[] = [];
  vi.stubGlobal("fetch", vi.fn<typeof fetch>(async (_url, init) => {
    if (new Headers(init?.headers).get("Authorization") !== "Bearer access-2") return new Response(null, { status: 401 });
    if (init?.method === "PUT") { puts.push(String(init.body)); return new Response(first.response); }
    return new Response(wire("single-created").response);
  }));
  const attempt = await openAttemptAnswers(data, "suspended-outage");
  vi.useFakeTimers();
  attempt.select(data.questions[0].attemptQuestionId, first.request.answer.selectedOptionIds[0]);
  await vi.advanceTimersByTimeAsync(1);
  expect(attempt.getState().status).toBe("offline");
  // The service-disconnected suspension stops answering; the answer stays on this device.
  attempt.setEditingAllowed(false);
  reachable = true;
  await vi.advanceTimersByTimeAsync(60_000);
  expect(puts).toEqual([]);
  expect(attempt.getState().answers).toEqual({ [data.questions[0].attemptQuestionId]: first.request.answer.selectedOptionIds[0] });
  attempt.setEditingAllowed(true);
  await vi.advanceTimersByTimeAsync(1);
  expect(puts).toEqual([JSON.stringify(first.request)]);
  expect(attempt.getState().status).toBe("saved");
  attempt.close();
});

describe("clearing a single-choice answer", () => {
  const cleared = () => JSON.parse(wire("clear-created").response).data as AttemptSnapshot;
  const question = (data: AttemptSnapshot) => data.questions[0].attemptQuestionId;

  it("saves the empty selection as the next revision and shows the question unanswered", async () => {
    const data = cleared(), save = wire("clear-save"), clear = wire("clear-save-empty");
    const ids = vi.spyOn(crypto, "randomUUID").mockReturnValueOnce(save.request.operationId);
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(new Response(save.response));
    vi.stubGlobal("fetch", fetcher);
    const attempt = await openAttemptAnswers(data, "clear-saved");
    attempt.select(question(data), save.request.answer.selectedOptionIds[0]);
    await vi.waitFor(() => expect(attempt.getState().status).toBe("saved"));
    ids.mockReturnValueOnce(clear.request.operationId);
    fetcher.mockResolvedValueOnce(new Response(clear.response));
    attempt.clear(question(data));
    expect(attempt.getState().answers).toEqual({});
    await vi.waitFor(() => expect(attempt.getState().status).toBe("saved"));
    expect(JSON.parse(String(fetcher.mock.calls[1][1]?.body))).toEqual(clear.request);
    expect(createBackendAnswerStorage("clear-saved", data.attemptId).read()?.questions[0]).toMatchObject({
      accepted: { revision: 2, selectedOptionIds: [] }, pending: null, draft: null,
    });
    attempt.close();
  });
  it("issues no request when clearing a question the exam service holds no answer for", async () => {
    const data = cleared();
    const fetcher = vi.fn<typeof fetch>();
    vi.stubGlobal("fetch", fetcher);
    const attempt = await openAttemptAnswers(data, "clear-unsaved");
    const before = createBackendAnswerStorage("clear-unsaved", data.attemptId).read();
    attempt.clear(question(data));
    await new Promise(resolve => setTimeout(resolve, 10));
    expect(attempt.getState()).toEqual({ status: "saved", answers: {} });
    expect(createBackendAnswerStorage("clear-unsaved", data.attemptId).read()).toEqual(before);
    expect(fetcher).not.toHaveBeenCalled();
    attempt.close();
  });
  it("retains a clear made while the service is unreachable and settles it from the recorded lookup after a restart", async () => {
    const data = cleared(), save = wire("clear-save"), clear = wire("clear-save-empty");
    const ids = vi.spyOn(crypto, "randomUUID").mockReturnValueOnce(save.request.operationId);
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(new Response(save.response));
    vi.stubGlobal("fetch", fetcher);
    const attempt = await openAttemptAnswers(data, "clear-offline");
    attempt.select(question(data), save.request.answer.selectedOptionIds[0]);
    await vi.waitFor(() => expect(attempt.getState().status).toBe("saved"));
    ids.mockReturnValueOnce(clear.request.operationId);
    fetcher.mockRejectedValue(new TypeError("unreachable"));
    attempt.clear(question(data));
    await vi.waitFor(() => expect(attempt.getState().status).toBe("offline"));
    expect(attempt.getState().answers).toEqual({});
    expect(createBackendAnswerStorage("clear-offline", data.attemptId).read()?.questions[0]).toMatchObject({
      accepted: { revision: 1 }, draft: { selectedOptionIds: [] }, pending: { operationId: clear.request.operationId, answer: { selectedOptionIds: [] } },
    });
    attempt.close();
    fetcher.mockReset();
    fetcher.mockResolvedValueOnce(new Response(wire("clear-operation-accepted").response))
      .mockResolvedValueOnce(new Response(wire("clear-snapshot").response));
    const restored = await openAttemptAnswers(data, "clear-offline");
    expect(restored.getState()).toEqual({ status: "saved", answers: {} });
    expect(createBackendAnswerStorage("clear-offline", data.attemptId).read()?.questions[0]).toMatchObject({
      accepted: { revision: 2, selectedOptionIds: [], lastOperationId: clear.request.operationId }, draft: null, pending: null,
    });
    expect(fetcher).toHaveBeenCalledTimes(2);
    restored.close();
  });

  it("submits a retained clear as an empty final answer the exam service accepts", async () => {
    const save = wire("clear-save"), clear = wire("clear-save-empty");
    const ack = JSON.parse(save.response).data;
    const data = { ...cleared(), answers: [{ attemptQuestionId: ack.attemptQuestionId, revision: 1, lastOperationId: save.request.operationId,
      serverSavedAt: ack.serverSavedAt, answer: { kind: "Single" as const, selectedOptionIds: save.request.answer.selectedOptionIds, text: null } }] };
    const storage = createBackendAnswerStorage("clear-final", data.attemptId);
    (await openAttemptAnswers(data, "clear-final", storage)).close();
    const record = storage.read()!;
    record.editSequence = 1;
    record.questions[0].draft = { editId: 1, selectedOptionIds: [] };
    storage.write(record);
    vi.stubGlobal("fetch", vi.fn<typeof fetch>());
    const attempt = await openAttemptAnswers(data, "clear-final", storage, false);
    expect(attempt.getState().answers).toEqual({});
    vi.spyOn(crypto, "randomUUID").mockReturnValueOnce(clear.request.operationId);
    const finalAnswers = await attempt.prepareFinalAnswers();
    expect(finalAnswers).toEqual([{ ...clear.request, attemptQuestionId: question(data) }]);
    expect(submissionRequestSchema.safeParse({ operationId: crypto.randomUUID(), finalAnswers }).success).toBe(true);
    attempt.close();
  });
  it("queues no second clear while an earlier clear is still waiting for the exam service", async () => {
    const data = cleared(), save = wire("clear-save"), clear = wire("clear-save-empty");
    const ids = vi.spyOn(crypto, "randomUUID").mockReturnValueOnce(save.request.operationId);
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(new Response(save.response));
    vi.stubGlobal("fetch", fetcher);
    const attempt = await openAttemptAnswers(data, "clear-twice");
    attempt.select(question(data), save.request.answer.selectedOptionIds[0]);
    await vi.waitFor(() => expect(attempt.getState().status).toBe("saved"));
    ids.mockReturnValueOnce(clear.request.operationId);
    let deliver!: (response: Response) => void;
    fetcher.mockReturnValueOnce(new Promise(resolve => { deliver = resolve; }));
    attempt.clear(question(data));
    attempt.clear(question(data));
    deliver(new Response(clear.response));
    await vi.waitFor(() => expect(attempt.getState().status).toBe("saved"));
    // Only this attempt's saves: a recovery timer left by an earlier test may still be checking another attempt.
    expect(fetcher.mock.calls.filter(([url]) => String(url).includes(data.attemptId))).toHaveLength(2);
    expect(createBackendAnswerStorage("clear-twice", data.attemptId).read()?.questions[0]).toMatchObject({ accepted: { revision: 2 }, draft: null, pending: null });
    attempt.close();
  });
});

describe("answering a multiple-response question", () => {
  const mixed = () => JSON.parse(wire("multiple-created").response).data as AttemptSnapshot;
  const of = (data: AttemptSnapshot, type: "Single" | "Multiple") => data.questions.find(q => q.questionType === type)!.attemptQuestionId;
  const selection = (name: string) => wire(name).request.answer.selectedOptionIds;

  it("saves each change as the next revision of the whole selection, alongside a single-choice answer", async () => {
    const data = mixed(), single = wire("multiple-single-save"), first = wire("multiple-save"), more = wire("multiple-save-more");
    const ids = vi.spyOn(crypto, "randomUUID");
    const fetcher = vi.fn<typeof fetch>();
    vi.stubGlobal("fetch", fetcher);
    const attempt = await openAttemptAnswers(data, "multiple-saved");
    for (const [save, change] of [
      [single, () => attempt.select(of(data, "Single"), selection("multiple-single-save")[0])],
      [first, () => attempt.setSelection(of(data, "Multiple"), selection("multiple-save"))],
      // The player adds an option at the end; the exam service holds selections in canonical order.
      [more, () => attempt.setSelection(of(data, "Multiple"), [...selection("multiple-save-more")].reverse())],
    ] as const) {
      ids.mockReturnValueOnce(save.request.operationId);
      fetcher.mockResolvedValueOnce(new Response(save.response));
      change();
      await vi.waitFor(() => expect(attempt.getState().status).toBe("saved"));
    }
    expect(fetcher.mock.calls.map(([, init]) => JSON.parse(String(init?.body)))).toEqual([single.request, first.request, more.request]);
    expect(attempt.getState().answers).toEqual({
      [of(data, "Single")]: selection("multiple-single-save")[0],
      [of(data, "Multiple")]: selection("multiple-save-more"),
    });
    attempt.close();
  });
  it("retains a change whose response was lost and settles it from the recorded lookup after a restart", async () => {
    const data = mixed(), first = wire("multiple-save"), more = wire("multiple-save-more");
    const ids = vi.spyOn(crypto, "randomUUID").mockReturnValueOnce(first.request.operationId);
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(new Response(first.response));
    vi.stubGlobal("fetch", fetcher);
    const attempt = await openAttemptAnswers(data, "multiple-lost");
    attempt.setSelection(of(data, "Multiple"), selection("multiple-save"));
    await vi.waitFor(() => expect(attempt.getState().status).toBe("saved"));
    ids.mockReturnValueOnce(more.request.operationId);
    fetcher.mockRejectedValueOnce(new TypeError("lost save response"));
    attempt.setSelection(of(data, "Multiple"), selection("multiple-save-more"));
    await vi.waitFor(() => expect(attempt.getState().status).toBe("recovery-required"));
    expect(attempt.getState().answers).toEqual({ [of(data, "Multiple")]: selection("multiple-save-more") });
    attempt.close();
    fetcher.mockReset();
    fetcher.mockResolvedValueOnce(new Response(wire("multiple-operation-accepted").response))
      .mockResolvedValueOnce(new Response(wire("multiple-snapshot").response));
    const restored = await openAttemptAnswers(data, "multiple-lost");
    expect(restored.getState()).toMatchObject({ status: "saved", answers: { [of(data, "Multiple")]: selection("multiple-save-more") } });
    expect(createBackendAnswerStorage("multiple-lost", data.attemptId).read()?.questions.find(q => q.questionId === of(data, "Multiple"))).toMatchObject({
      accepted: { revision: 2, selectedOptionIds: selection("multiple-save-more"), lastOperationId: more.request.operationId }, draft: null, pending: null,
    });
    expect(fetcher).toHaveBeenCalledTimes(2);
    restored.close();
  });

  it("keeps a selection the exam service refused as stale until confirmed, then submits it over the newer revision", async () => {
    const data = mixed(), conflict = wire("multiple-save-conflict"), submission = wire("multiple-submission") as unknown as { request: SubmissionRequest };
    vi.spyOn(crypto, "randomUUID").mockReturnValueOnce(conflict.request.operationId)
      .mockReturnValueOnce(submission.request.finalAnswers[0].operationId as ReturnType<typeof crypto.randomUUID>);
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(new Response(conflict.response, { status: 409 }))
      .mockResolvedValueOnce(new Response(wire("multiple-operation-absent").response))
      .mockResolvedValueOnce(new Response(wire("multiple-snapshot").response));
    vi.stubGlobal("fetch", fetcher);
    const attempt = await openAttemptAnswers(data, "multiple-conflict");
    attempt.setSelection(of(data, "Multiple"), selection("multiple-save-conflict"));
    await vi.waitFor(() => expect(attempt.getState().status).toBe("conflict"), { timeout: 3000 });
    expect(JSON.parse(String(fetcher.mock.calls[0][1]?.body))).toEqual(conflict.request);
    expect(attempt.getState().answers[of(data, "Multiple")]).toEqual(selection("multiple-save-conflict"));
    attempt.setEditingAllowed(false);
    attempt.confirmConflict();
    const finalAnswers = await attempt.prepareFinalAnswers();
    expect(finalAnswers).toEqual(submission.request.finalAnswers);
    expect(submissionRequestSchema.safeParse({ operationId: submission.request.operationId, finalAnswers }).success).toBe(true);
    attempt.close();
  });

  it("sends nothing for a selection the question cannot hold", async () => {
    const data = mixed();
    const fetcher = vi.fn<typeof fetch>();
    vi.stubGlobal("fetch", fetcher);
    const attempt = await openAttemptAnswers(data, "multiple-invalid");
    const single = data.questions.find(q => q.questionType === "Single")!;
    attempt.setSelection(single.attemptQuestionId, single.options.slice(0, 2).map(o => o.optionId));
    attempt.setSelection(of(data, "Multiple"), [single.options[0].optionId]);
    await new Promise(resolve => setTimeout(resolve, 10));
    expect(attempt.getState()).toEqual({ status: "saved", answers: {} });
    expect(fetcher).not.toHaveBeenCalled();
    attempt.close();
  });
});

describe("mid-exam deadline extensions", () => {
  it("accepts a later deadline from a save acknowledgment and keeps answering past the original deadline", async () => {
    const data = snapshot(), first = wire("single-save"), second = wire("single-save-successor");
    const extendedDeadline = new Date(Date.parse(data.deadlineAt) + 15 * 60_000).toISOString();
    const extendedAck = JSON.parse(first.response);
    extendedAck.data.deadlineAt = extendedDeadline;
    const secondAck = JSON.parse(second.response);
    secondAck.data.deadlineAt = extendedDeadline;
    const acks = [extendedAck, secondAck];
    const fetcher = vi.fn<typeof fetch>(async (url, init) => {
      if (!String(url).includes(data.attemptId)) return new Response(null, { status: 503 });
      const sent = JSON.parse(String(init?.body));
      const ack = acks.shift()!;
      ack.data.operationId = sent.operationId;
      ack.data.acceptedRevision = sent.revision;
      return new Response(JSON.stringify(ack));
    });
    vi.stubGlobal("fetch", fetcher);
    const attempt = await openAttemptAnswers(data, "extended-ack");
    attempt.select(data.questions[0].attemptQuestionId, first.request.answer.selectedOptionIds[0]);
    await vi.waitFor(() => expect(attempt.getState().status).toBe("saved"));
    expect(attempt.getDeadlineAt()).toBe(extendedDeadline);
    vi.spyOn(serverClock, "now").mockReturnValue(Date.parse(data.deadlineAt) + 60_000);
    attempt.select(data.questions[0].attemptQuestionId, second.request.answer.selectedOptionIds[0]);
    await vi.waitFor(() => expect(attempt.getState().status).toBe("saved"));
    expect(fetcher.mock.calls.filter(([url]) => String(url).includes(data.attemptId))).toHaveLength(2);
    attempt.close();
  });

  it("refuses a shortened deadline from a save acknowledgment", async () => {
    const data = snapshot(), first = wire("single-save");
    const shortenedAck = JSON.parse(first.response);
    shortenedAck.data.deadlineAt = new Date(Date.parse(data.deadlineAt) - 60_000).toISOString();
    vi.stubGlobal("fetch", vi.fn<typeof fetch>(async (url, init) => {
      if (!String(url).includes(data.attemptId)) return new Response(null, { status: 503 });
      const sent = JSON.parse(String(init?.body));
      shortenedAck.data.operationId = sent.operationId;
      shortenedAck.data.acceptedRevision = sent.revision;
      return new Response(JSON.stringify(shortenedAck));
    }));
    const attempt = await openAttemptAnswers(data, "shortened-ack");
    attempt.select(data.questions[0].attemptQuestionId, first.request.answer.selectedOptionIds[0]);
    await vi.waitFor(() => expect(attempt.getState().status).toBe("recovery-required"));
    attempt.close();
  });
});

it("says when the exam service has no such attempt, and clears that once the attempt is found again", async () => {
  const data = snapshot(), first = wire("single-save");
  vi.spyOn(crypto, "randomUUID").mockReturnValue(first.request.operationId);
  // The server lost the attempt (a restarted mock, say): every check is refused as not found.
  let known = false;
  const missing = () => new Response(JSON.stringify({ success: false, message: "Attempt not found", data: null, errors: null }), { status: 404 });
  vi.stubGlobal("fetch", vi.fn<typeof fetch>(async (url, init) => {
    if (init?.method === "PUT") throw new TypeError("lost");
    if (!known) return missing();
    return new Response(wire(String(url).endsWith("/operations/status") ? "single-operation-absent" : "single-created").response);
  }));
  const attempt = await openAttemptAnswers(data, "attempt-missing");
  attempt.select(data.questions[0].attemptQuestionId, first.request.answer.selectedOptionIds[0]);
  await vi.waitFor(() => expect(attempt.getState()).toMatchObject({ status: "recovery-required", attemptMissing: true }));
  // Answers stay on this device.
  expect(attempt.getState().answers).toEqual({ [data.questions[0].attemptQuestionId]: first.request.answer.selectedOptionIds[0] });
  known = true;
  attempt.recover();
  await vi.waitFor(() => expect(attempt.getState().attemptMissing).toBeUndefined());
  expect(attempt.getState().status).not.toBe("recovery-required");
  attempt.close();
});
