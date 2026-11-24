import { afterEach, expect, it, vi } from "vitest";
import { getSubmissionOperationStatus, submitAttempt } from "./attempt";

declare const __ATTEMPT_PROVIDER_CASES__: { cases: { name: string; response: string; request: { operationId: string; finalAnswers: { operationId: string; attemptQuestionId: string; baseRevision: number; revision: number; answer: { kind: "Single" | "Multiple"; selectedOptionIds: string[] } }[] } }[] };
const wire = (name: string) => __ATTEMPT_PROVIDER_CASES__.cases.find(c => c.name === name)!;
afterEach(() => vi.unstubAllGlobals());

it.each(["submission-accepted", "submission-replay", "submission-already-accepted", "submission-not-applied", "submission-empty", "clear-submission", "multiple-submission"])("decodes provider %s and sends the operation in the body", async name => {
  const provider = wire(name), result = JSON.parse(provider.response).data;
  const fetcher = vi.fn<typeof fetch>(async () => new Response(provider.response));
  vi.stubGlobal("fetch", fetcher);
  await expect(submitAttempt(result.receipt.attemptId, result.receipt.deadlineAt, provider.request)).resolves.toEqual(result);
  expect(JSON.parse(fetcher.mock.calls[0][1]?.body as string)).toEqual(provider.request);
});

it.each(["identity", "deadline", "status", "missing-outcome", "duplicate-outcome", "revision", "digest", "unapplied-revision"])("rejects malformed submission %s", async invalid => {
  const provider = wire(invalid === "unapplied-revision" ? "submission-not-applied" : "submission-accepted");
  const envelope = JSON.parse(provider.response), result = envelope.data;
  const { attemptId, deadlineAt } = result.receipt;
  if (invalid === "identity") result.receipt.attemptId = crypto.randomUUID();
  if (invalid === "deadline") result.receipt.deadlineAt = "2099-01-01T00:00:00Z";
  if (invalid === "status") result.receipt.status = "Active";
  if (invalid === "missing-outcome") result.finalAnswerResults = [];
  if (invalid === "duplicate-outcome") result.finalAnswerResults.push(result.finalAnswerResults[0]);
  if (invalid === "revision") result.finalAnswerResults[0].acceptedRevision = 7;
  if (invalid === "digest") result.receipt.answerDigest = "invalid";
  if (invalid === "unapplied-revision") result.finalAnswerResults[0].acceptedRevision = 1;
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(envelope))));
  await expect(submitAttempt(attemptId, deadlineAt, provider.request)).rejects.toMatchObject({ detail: { kind: "parse" } });
});

it.each(["submission-operation-accepted", "submission-operation-absent"])("decodes provider %s without mistaking Submit for SaveAnswer", async name => {
  const provider = wire(name), data = JSON.parse(provider.response).data;
  vi.stubGlobal("fetch", vi.fn(async () => new Response(provider.response)));
  await expect(getSubmissionOperationStatus(data.attemptId, data.operations[0].operationId)).resolves.toEqual(data.operations[0]);
});

it("accepts a provider submission result and operation lookup that gained fields, keeping none of them", async () => {
  const provider = wire("submission-accepted"), envelope = JSON.parse(provider.response), result = envelope.data;
  const lookup = JSON.parse(wire("submission-operation-accepted").response);
  const understood = structuredClone(result), understoodOperation = structuredClone(lookup.data.operations[0]);
  for (const node of [result, result.receipt, ...result.receipt.answerRevisions, ...result.finalAnswerResults, lookup.data, lookup.data.operations[0]])
    Object.assign(node, { addedByBackend: true });
  vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(new Response(JSON.stringify(envelope))).mockResolvedValueOnce(new Response(JSON.stringify(lookup))));
  await expect(submitAttempt(result.receipt.attemptId, result.receipt.deadlineAt, provider.request)).resolves.toEqual(understood);
  await expect(getSubmissionOperationStatus(lookup.data.attemptId, understoodOperation.operationId)).resolves.toEqual(understoodOperation);
});

it.each(["outcome", "reason"])("still refuses an unknown final-answer %s value", async field => {
  const provider = wire("submission-accepted"), envelope = JSON.parse(provider.response), result = envelope.data;
  if (field === "outcome") result.finalAnswerResults[0].outcome = "Merged";
  else result.receipt.reason = "Invigilator";
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(envelope))));
  await expect(submitAttempt(result.receipt.attemptId, result.receipt.deadlineAt, provider.request)).rejects.toMatchObject({ detail: { kind: "parse" } });
});

it("still sends only the closed submission request", async () => {
  const provider = wire("submission-accepted"), result = JSON.parse(provider.response).data;
  const fetcher = vi.fn<typeof fetch>();
  vi.stubGlobal("fetch", fetcher);
  await expect(submitAttempt(result.receipt.attemptId, result.receipt.deadlineAt, { ...provider.request, extra: true } as typeof provider.request)).rejects.toThrow();
  expect(fetcher).not.toHaveBeenCalled();
});

it.each([
  ["a repeated multiple-response option", (a: Answer) => ({ kind: "Multiple", selectedOptionIds: [a.selectedOptionIds[0], a.selectedOptionIds[0]] })],
  ["two single-choice options", () => ({ kind: "Single", selectedOptionIds: [crypto.randomUUID(), crypto.randomUUID()] })],
  ["an essay over the exam service's limit", () => ({ kind: "Essay", text: "x".repeat(100_001) })],
  ["an essay without text", () => ({ kind: "Essay", text: null })],
  ["an essay with options", () => ({ kind: "Essay", text: "", selectedOptionIds: [] })],
  ["an extra answer field", (a: Answer) => ({ ...a, text: null })],
])("refuses to send a final answer with %s", async (_name, change) => {
  const provider = wire("multiple-submission");
  const request = structuredClone(provider.request) as unknown as { finalAnswers: { answer: unknown }[] };
  request.finalAnswers[0].answer = change(provider.request.finalAnswers[0].answer);
  const fetcher = vi.fn<typeof fetch>();
  vi.stubGlobal("fetch", fetcher);
  const { attemptId, deadlineAt } = JSON.parse(provider.response).data.receipt;
  await expect(submitAttempt(attemptId, deadlineAt, request as never)).rejects.toThrow();
  expect(fetcher).not.toHaveBeenCalled();
});
type Answer = { kind: string; selectedOptionIds: string[] };
