import { afterEach, expect, it, vi } from "vitest";
import { getAnswerOperationStatus, getAttempt, saveAttemptAnswer } from "./attempt";

declare const __ATTEMPT_PROVIDER_CASES__: { cases: { name: string; path: string; request: { operationId: string; baseRevision: number; revision: number; answer: { kind: "Single" | "Multiple"; selectedOptionIds: string[] } }; response: string; status: number }[] };
const cases = __ATTEMPT_PROVIDER_CASES__.cases;
afterEach(() => vi.unstubAllGlobals());

it.each(["single-operation-absent", "single-operation-accepted", "single-operation-after-successor"])("decodes provider operation lookup %s", async name => {
  const wire = cases.find(c => c.name === name)!;
  const data = JSON.parse(wire.response).data;
  const operationId = data.operations[0].operationId;
  const fetcher = vi.fn(async () => new Response(wire.response));
  vi.stubGlobal("fetch", fetcher);
  await expect(getAnswerOperationStatus(data.attemptId, operationId)).resolves.toEqual(data.operations[0]);
  expect(fetcher.mock.calls[0]).toMatchObject([`/api/v1${wire.path}`, { method: "POST", cache: "no-store", body: JSON.stringify({ operationIds: [operationId] }) }]);
});

it.each(["attempt", "operation", "revision", "type", "duplicate", "negative"])("rejects an inconsistent %s operation lookup", async field => {
  const envelope = JSON.parse(cases.find(c => c.name === "single-operation-accepted")!.response);
  const { attemptId } = envelope.data;
  const operationId = envelope.data.operations[0].operationId;
  if (field === "attempt") envelope.data.attemptId = crypto.randomUUID();
  if (field === "operation") envelope.data.operations[0].operationId = crypto.randomUUID();
  if (field === "revision") envelope.data.operations[0].acceptedRevision = null;
  if (field === "type") envelope.data.operations[0].operationType = "Submit";
  if (field === "duplicate") envelope.data.operations.push(envelope.data.operations[0]);
  if (field === "negative") envelope.data.operations[0].found = false;
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(envelope))));
  await expect(getAnswerOperationStatus(attemptId, operationId)).rejects.toMatchObject({ detail: { kind: "parse" } });
});

it.each(["single-save", "multiple-single-save", "multiple-save", "multiple-save-more"])("saves the exact durable operation %s through the provider route and envelope", async name => {
  const wire = cases.find(c => c.name === name)!;
  const ack = JSON.parse(wire.response).data;
  const fetcher = vi.fn(async () => new Response(wire.response));
  vi.stubGlobal("fetch", fetcher);
  await expect(saveAttemptAnswer(ack.attemptId, ack.attemptQuestionId, wire.request)).resolves.toEqual(ack);
  expect(fetcher.mock.calls[0]).toMatchObject([`/api/v1${wire.path}`, { method: "PUT", body: JSON.stringify(wire.request) }]);
});

it.each(["single-save-stale-replay", "malformed", "wrong-question", "wrong-attempt", "wrong-revision"])("rejects %s as an acknowledgment for a successor", async name => {
  const second = cases.find(c => c.name === "single-save-successor")!;
  const ack = JSON.parse(second.response).data;
  const envelope = JSON.parse((name === "single-save-stale-replay" ? cases.find(c => c.name === name)! : second).response);
  if (name === "malformed") delete envelope.data.serverSavedAt;
  if (name === "wrong-question") envelope.data.attemptQuestionId = crypto.randomUUID();
  if (name === "wrong-attempt") envelope.data.attemptId = crypto.randomUUID();
  if (name === "wrong-revision") envelope.data.acceptedRevision++;
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(envelope))));
  await expect(saveAttemptAnswer(ack.attemptId, ack.attemptQuestionId, second.request)).rejects.toMatchObject({ detail: { kind: "parse" } });
});

it("preserves the provider conflict code and HTTP status", async () => {
  const conflict = cases.find(c => c.name === "single-save-conflict")!;
  vi.stubGlobal("fetch", vi.fn(async () => new Response(conflict.response, { status: conflict.status })));
  await expect(saveAttemptAnswer("attempt", "question", conflict.request)).rejects.toMatchObject({ detail: { status: 409, code: "ANSWER_REVISION_CONFLICT" } });
});

it.each([
  ["single-deadline-rejected", "DEADLINE_REACHED"],
  ["submission-save-finalized", "ATTEMPT_FINALIZED"],
])("preserves terminal provider rejection %s separately from revision conflicts", async (name, code) => {
  const wire = cases.find(c => c.name === name)!;
  const save = cases.find(c => c.name === "single-save-successor")!;
  vi.stubGlobal("fetch", vi.fn(async () => new Response(wire.response, { status: wire.status })));
  await expect(saveAttemptAnswer("attempt", "question", save.request)).rejects.toMatchObject({ detail: { status: 409, code } });
});

it("decodes an already-accepted save replay after deadline as accepted on a submitted attempt", async () => {
  const wire = cases.find(c => c.name === "single-deadline-accepted-replay")!;
  const ack = JSON.parse(wire.response).data;
  vi.stubGlobal("fetch", vi.fn(async () => new Response(wire.response)));
  await expect(saveAttemptAnswer(ack.attemptId, ack.attemptQuestionId, wire.request)).resolves.toMatchObject({
    acceptedRevision: 2, status: "Submitted",
  });
});

it("accepts a provider acknowledgment and operation lookup that gained fields, keeping none of them", async () => {
  const save = cases.find(c => c.name === "single-save")!, lookup = cases.find(c => c.name === "single-operation-accepted")!;
  const ack = JSON.parse(save.response), status = JSON.parse(lookup.response);
  const understoodAck = structuredClone(ack.data), understoodOperation = structuredClone(status.data.operations[0]);
  Object.assign(ack.data, { addedByBackend: 1 });
  Object.assign(status.data, { addedByBackend: 1 });
  Object.assign(status.data.operations[0], { addedByBackend: 1 });
  vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(new Response(JSON.stringify(ack))).mockResolvedValueOnce(new Response(JSON.stringify(status))));
  await expect(saveAttemptAnswer(ack.data.attemptId, ack.data.attemptQuestionId, save.request)).resolves.toEqual(understoodAck);
  await expect(getAnswerOperationStatus(status.data.attemptId, understoodOperation.operationId)).resolves.toEqual(understoodOperation);
});

it("still refuses an acknowledgment with an unknown attempt status", async () => {
  const save = cases.find(c => c.name === "single-save")!, ack = JSON.parse(save.response);
  ack.data.status = "Paused";
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(ack))));
  await expect(saveAttemptAnswer(ack.data.attemptId, ack.data.attemptQuestionId, save.request)).rejects.toMatchObject({ detail: { kind: "parse" } });
});

it("saves a cleared single-choice answer as the recorded empty selection", async () => {
  const wire = cases.find(c => c.name === "clear-save-empty")!;
  const ack = JSON.parse(wire.response).data;
  expect(wire.request.answer.selectedOptionIds).toEqual([]);
  const fetcher = vi.fn(async () => new Response(wire.response));
  vi.stubGlobal("fetch", fetcher);
  await expect(saveAttemptAnswer(ack.attemptId, ack.attemptQuestionId, wire.request)).resolves.toEqual(ack);
  expect(fetcher.mock.calls[0]).toMatchObject([`/api/v1${wire.path}`, { method: "PUT", body: JSON.stringify(wire.request) }]);
});

it("reads a cleared answer back as an empty saved selection", async () => {
  const wire = cases.find(c => c.name === "clear-snapshot")!;
  const data = JSON.parse(wire.response).data;
  vi.stubGlobal("fetch", vi.fn(async () => new Response(wire.response)));
  const snapshot = await getAttempt(data.attemptId);
  expect(snapshot.answers).toMatchObject([{ revision: 2, answer: { kind: "Single", selectedOptionIds: [] } }]);
});
