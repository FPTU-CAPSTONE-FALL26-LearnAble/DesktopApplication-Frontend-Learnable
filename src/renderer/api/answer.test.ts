import { afterEach, expect, it, vi } from "vitest";
import { saveAttemptAnswer } from "./attempt";

declare const __ATTEMPT_PROVIDER_CASES__: { cases: { name: string; path: string; request: { operationId: string; baseRevision: number; revision: number; answer: { kind: "Single"; selectedOptionIds: string[] } }; response: string; status: number }[] };
const cases = __ATTEMPT_PROVIDER_CASES__.cases;
afterEach(() => vi.unstubAllGlobals());

it("saves the exact durable operation through the provider route and envelope", async () => {
  const wire = cases.find(c => c.name === "single-save")!;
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
