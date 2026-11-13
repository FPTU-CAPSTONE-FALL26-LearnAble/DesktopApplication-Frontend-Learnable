import { afterEach, expect, it, vi } from "vitest";
import { getAttempt, openScheduleAttempt } from "./attempt";
import type { AttemptSnapshot } from "@shared/domain/attempt";

declare const __ATTEMPT_PROVIDER_CASES__: { cases: { name: string; path: string; method: string; status: number; response: string }[] };
export const attemptCases = __ATTEMPT_PROVIDER_CASES__.cases;
afterEach(() => vi.unstubAllGlobals());

it.each(["created", "existing"])("handles provider %s start and loads the complete snapshot without a questions endpoint", async name => {
  const wire = attemptCases.find(c => c.name === name)!;
  const data = JSON.parse(wire.response).data;
  const fetcher = vi.fn().mockImplementation(async (_url, init) => new Response(wire.response, { status: init.method === "POST" ? wire.status : 200 }));
  vi.stubGlobal("fetch", fetcher);
  const attempt = await openScheduleAttempt(data.examScheduleId);
  expect(data).toMatchObject(attempt.attempt!); // Fields the desktop does not understand are dropped.
  expect(attempt.attemptId).toBe(data.attemptId);
  expect(attempt.endsAt).toBe(data.deadlineAt);
  expect(fetcher.mock.calls.map(([url, init]) => [url, init.method ?? "GET"])).toEqual([
    [`/api/v1${wire.path}`, "POST"], [`/api/v1/exam-attempts/${data.attemptId}`, "GET"],
  ]);
});

it.each<[string, (data: AttemptSnapshot) => void]>([
  ["empty paper", data => { data.questions = []; }],
  ["duplicate question identity", data => { data.questions.push(data.questions[0]); }],
  ["authoring identity substituted", data => { Object.assign(data.questions[0], { questionId: data.questions[0].attemptQuestionId }); delete (data.questions[0] as Partial<AttemptSnapshot["questions"][number]>).attemptQuestionId; }],
  ["unknown question type", data => { Object.assign(data.questions[0], { questionType: "Unknown" }); }],
  ["invalid options", data => { data.questions.find(q => q.questionType === "Single")!.options = []; }],
  ["duplicate options", data => { const q = data.questions.find(q => q.questionType === "Single")!; q.options.push(q.options[0]); }],
  ["grading leak", data => { Object.assign(data.questions[0], { referenceAnswer: "secret" }); }],
  ["correct answer leak", data => { Object.assign(data.questions.find(q => q.options.length)!.options[0], { isCorrect: true }); }],
  ["answer outside paper", data => { data.answers[0].attemptQuestionId = crypto.randomUUID(); }],
  ["answer outside options", data => { data.answers[0].answer.selectedOptionIds = [crypto.randomUUID()]; }],
  ["invalid revision", data => { data.answers[0].revision = -1; }],
  ["missing last operation", data => { Object.assign(data.answers[0], { lastOperationId: undefined }); }],
  ["missing receipt", data => { data.status = "Submitted"; }],
])("rejects %s in the complete snapshot before presentation", async (_name, mutate) => {
  const envelope = JSON.parse(attemptCases.find(c => c.name === "resumed")!.response);
  const id = envelope.data.attemptId;
  mutate(envelope.data);
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(envelope))));
  await expect(getAttempt(id)).rejects.toMatchObject({ detail: { kind: "parse" } });
});

it("loads a snapshot whose answer-key fields are present but empty", async () => {
  const envelope = JSON.parse(attemptCases.find(c => c.name === "resumed")!.response);
  const understood = structuredClone(envelope.data);
  for (const question of envelope.data.questions) {
    question.referenceAnswer = null;
    for (const option of question.options) option.isCorrect = null;
  }
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(envelope))));
  await expect(getAttempt(understood.attemptId)).resolves.toMatchObject(understood);
});

it.each(["resumed", "finalized"])("loads a provider %s snapshot that gained fields at every level and keeps none of them", async name => {
  const envelope = JSON.parse(attemptCases.find(c => c.name === name)!.response);
  const understood = structuredClone(envelope.data);
  const data = envelope.data, added = { addedByBackend: "ignored" };
  Object.assign(data, added);
  for (const question of data.questions) {
    for (const node of [question, question.audio, ...question.options, ...question.options.map((o: { audio: unknown }) => o.audio)]) if (node) Object.assign(node, added);
  }
  for (const saved of data.answers) { Object.assign(saved, added); Object.assign(saved.answer, added); }
  if (data.receipt) { Object.assign(data.receipt, added); for (const r of data.receipt.answerRevisions) Object.assign(r, added); }
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(envelope))));
  await expect(getAttempt(data.attemptId)).resolves.toEqual(understood);
});

it.each<[string, (data: AttemptSnapshot) => void]>([
  ["attempt status", data => { Object.assign(data, { status: "Paused" }); }],
  ["answer kind", data => { Object.assign(data.answers[0].answer, { kind: "Ranking" }); }],
  ["receipt reason", data => { Object.assign(data.receipt!, { reason: "Invigilator" }); }],
])("still refuses an unknown %s value", async (_name, mutate) => {
  const envelope = JSON.parse(attemptCases.find(c => c.name === "finalized")!.response);
  mutate(envelope.data);
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(envelope))));
  await expect(getAttempt(envelope.data.attemptId)).rejects.toMatchObject({ detail: { kind: "parse" } });
});

it.each([401, 403, 409])("preserves a definitive HTTP %s failure without creating or reconciling again", async status => {
  const fetcher = vi.fn(async () => new Response(JSON.stringify({ success: false, data: null, errors: ["EXAM_UNAVAILABLE"] }), { status }));
  vi.stubGlobal("fetch", fetcher);
  await expect(openScheduleAttempt("schedule")).rejects.toMatchObject({ detail: { status } });
  expect(fetcher).toHaveBeenCalledTimes(1);
});

it.each(["invalid-json", "server-failure"])("reconciles an ambiguous %s start through the schedule", async failure => {
  const wire = attemptCases.find(c => c.name === "created")!;
  const data = JSON.parse(wire.response).data;
  const fetcher = vi.fn().mockResolvedValueOnce(new Response("uncertain", { status: failure === "server-failure" ? 500 : 201 }))
    .mockImplementation(async () => new Response(wire.response));
  vi.stubGlobal("fetch", fetcher);
  await expect(openScheduleAttempt(data.examScheduleId)).resolves.toMatchObject({ attemptId: data.attemptId, endsAt: data.deadlineAt });
  expect(fetcher.mock.calls.map(([, init]) => init.method ?? "GET")).toEqual(["POST", "GET", "GET"]);
});

it.each(["existing", "resumed", "finalized", "single-created"])("retains the complete provider %s snapshot", async name => {
  const wire = attemptCases.find(c => c.name === name)!;
  const data = JSON.parse(wire.response).data;
  vi.stubGlobal("fetch", vi.fn(async () => new Response(wire.response, { status: 200 })));
  const result = await openScheduleAttempt(data.examScheduleId, { recoverFirst: true });
  expect(data).toMatchObject(result.attempt!);
  expect(result.endsAt).toBe(data.deadlineAt);
});

it("requires a definitive absence before another creation request on retry", async () => {
  const wire = attemptCases.find(c => c.name === "created")!;
  const data = JSON.parse(wire.response).data;
  const fetcher = vi.fn().mockRejectedValueOnce(new TypeError("offline"));
  vi.stubGlobal("fetch", fetcher);
  await expect(openScheduleAttempt(data.examScheduleId, { recoverFirst: true })).rejects.toMatchObject({ detail: { kind: "network" } });
  expect(fetcher).toHaveBeenCalledTimes(1);
  expect(fetcher.mock.calls[0][1].method).toBe("GET");
  fetcher.mockResolvedValueOnce(new Response(attemptCases.find(c => c.name === "absent")!.response, { status: 404 }))
    .mockImplementation(async () => new Response(wire.response));
  await expect(openScheduleAttempt(data.examScheduleId, { recoverFirst: true })).resolves.toMatchObject({ attemptId: data.attemptId });
  expect(fetcher.mock.calls.slice(1).map(([, init]) => init.method ?? "GET")).toEqual(["GET", "POST", "GET"]);
});

it("never replaces a missing signed attempt and rejects a changed identity or deadline", async () => {
  const wire = attemptCases.find(c => c.name === "created")!;
  const data = JSON.parse(wire.response).data;
  const fetcher = vi.fn().mockResolvedValue(new Response(attemptCases.find(c => c.name === "absent")!.response, { status: 404 }));
  vi.stubGlobal("fetch", fetcher);
  await expect(openScheduleAttempt(data.examScheduleId, { expectedAttemptId: data.attemptId })).rejects.toMatchObject({ detail: { kind: "not_found" } });
  expect(fetcher).toHaveBeenCalledTimes(1);
  for (const change of [{ attemptId: crypto.randomUUID() }, { deadlineAt: "2099-01-01T00:00:00Z" }]) {
    fetcher.mockImplementationOnce(async () => new Response(wire.response))
      .mockImplementationOnce(async () => new Response(JSON.stringify({ success: true, data: { ...data, ...change } })));
    await expect(openScheduleAttempt(data.examScheduleId, { expectedAttemptId: data.attemptId })).rejects.toMatchObject({ detail: { kind: "parse" } });
  }
});

it("recovers a lost start response by the same schedule without another creation or deadline change", async () => {
  const wire = attemptCases.find(c => c.name === "lost-response-recovery")!;
  const data = JSON.parse(wire.response).data;
  const fetcher = vi.fn().mockRejectedValueOnce(new TypeError("lost response"))
    .mockImplementation(async () => new Response(wire.response));
  vi.stubGlobal("fetch", fetcher);
  const attempt = await openScheduleAttempt(data.examScheduleId);
  expect(attempt.attemptId).toBe(data.attemptId);
  expect(attempt.endsAt).toBe(data.deadlineAt);
  expect(fetcher.mock.calls.map(([url, init]) => [url, init.method ?? "GET"])).toEqual([
    [`/api/v1${wire.path}`, "POST"], [`/api/v1${wire.path}`, "GET"], [`/api/v1/exam-attempts/${data.attemptId}`, "GET"],
  ]);
});
