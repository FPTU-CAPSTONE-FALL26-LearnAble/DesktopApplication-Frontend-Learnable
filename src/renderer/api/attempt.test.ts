import { afterEach, expect, it, vi } from "vitest";
import { getAttempt, openScheduleAttempt } from "./attempt";
import { submissionRequestSchema } from "@shared/contracts/attempt";
import type { AttemptSnapshot } from "@shared/domain/attempt";

declare const __ATTEMPT_PROVIDER_CASES__: { cases: { name: string; path: string; method: string; status: number; response: string; request?: unknown }[] };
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

// Coding: a C question next to a single-choice one, as the exam service sends it.
type CodingQuestionWire = AttemptSnapshot["questions"][number] & { coding: NonNullable<AttemptSnapshot["questions"][number]["coding"]> };
const codingQuestion = (data: AttemptSnapshot) => data.questions.find(q => q.questionType === "Coding") as CodingQuestionWire;
const codingAnswer = (data: AttemptSnapshot) => data.answers.find(a => a.attemptQuestionId === codingQuestion(data).attemptQuestionId)!;

it("starts a provider Coding paper and keeps the question's statement parts, runtimes and examples", async () => {
  const wire = attemptCases.find(c => c.name === "coding-created")!;
  const data = JSON.parse(wire.response).data;
  vi.stubGlobal("fetch", vi.fn().mockImplementation(async (_url, init) => new Response(wire.response, { status: init.method === "POST" ? wire.status : 200 })));
  const attempt = await openScheduleAttempt(data.examScheduleId);
  expect(attempt.attempt).toEqual(data);
  const coding = codingQuestion(attempt.attempt!).coding;
  expect(Object.keys(coding.starterCodes)).toContain(coding.languageCode);
  expect(coding.examples.length).toBeGreaterThan(0);
});

it.each(["coding-snapshot", "coding-finalized"])("loads the provider %s with its saved program and runtime", async name => {
  const envelope = JSON.parse(attemptCases.find(c => c.name === name)!.response);
  const understood = structuredClone(envelope.data);
  const added = { addedByBackend: "ignored" };
  // A runtime map gains keys only as new runtimes, so it is left as sent; every other level gains a field.
  const coding = codingQuestion(envelope.data).coding;
  for (const node of [coding, ...coding.examples, codingAnswer(envelope.data).answer]) Object.assign(node, added);
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(envelope))));
  const snapshot = await getAttempt(understood.attemptId);
  expect(snapshot).toEqual(understood);
  expect(codingAnswer(snapshot).answer).toMatchObject({ kind: "Coding", selectedOptionIds: null, text: null });
});

it.each<[string, (data: AttemptSnapshot) => void]>([
  ["Coding question without its settings", data => { delete (codingQuestion(data) as Partial<CodingQuestionWire>).coding; }],
  ["Coding settings on a choice question", data => { Object.assign(data.questions.find(q => q.questionType === "Single")!, { coding: codingQuestion(data).coding }); }],
  ["default runtime the question does not allow", data => { codingQuestion(data).coding.languageCode = "python3"; }],
  ["options on a Coding question", data => { codingQuestion(data).options = data.questions.find(q => q.questionType === "Single")!.options; }],
  ["answer format on a Coding question", data => { codingQuestion(data).answerFormat = "Text"; }],
  ["unknown answer format", data => { Object.assign(codingQuestion(data), { answerFormat: "Markdown" }); }],
  ["saved program in a runtime the question does not allow", data => { codingAnswer(data).answer.languageCode = "python3"; }],
  ["saved Coding answer without its program", data => { delete codingAnswer(data).answer.sourceCode; }],
  ["saved Coding answer carrying a selection", data => { codingAnswer(data).answer.selectedOptionIds = []; }],
  ["program on a saved choice answer", data => { Object.assign(data.answers.find(a => a.answer.kind === "Single")!.answer, { sourceCode: "int main(void) { return 0; }" }); }],
])("rejects %s in a Coding snapshot", async (name, mutate) => {
  const envelope = JSON.parse(attemptCases.find(c => c.name === "coding-snapshot")!.response);
  if (name === "program on a saved choice answer") {
    // The provider Coding paper has no saved choice answer, so borrow the resumed paper's.
    const resumed = JSON.parse(attemptCases.find(c => c.name === "resumed")!.response).data;
    const choice = resumed.answers[0];
    const question = resumed.questions.find((q: { attemptQuestionId: string }) => q.attemptQuestionId === choice.attemptQuestionId);
    envelope.data.questions = envelope.data.questions.filter((q: { questionType: string }) => q.questionType === "Coding")
      .concat({ ...question, position: 99 });
    envelope.data.answers.push(choice);
  }
  mutate(envelope.data);
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(envelope))));
  await expect(getAttempt(envelope.data.attemptId)).rejects.toMatchObject({ detail: { kind: "parse" } });
});

it("accepts the provider's final Coding answer and refuses one the exam service would reject", () => {
  const request = attemptCases.find(c => c.name === "coding-submission")!.request as { finalAnswers: { answer: Record<string, unknown> }[] };
  expect(submissionRequestSchema.parse(request)).toEqual(request);
  const changed = (answer: Record<string, unknown>) => submissionRequestSchema.safeParse({ ...request, finalAnswers: [{ ...request.finalAnswers[0], answer }] }).success;
  const answer = request.finalAnswers[0].answer;
  expect(changed({ ...answer, sourceCode: "x".repeat(16_384) })).toBe(true);
  expect(changed({ ...answer, sourceCode: "x".repeat(16_385) })).toBe(false);
  expect(changed({ ...answer, sourceCode: "int main(void) {\u0000}" })).toBe(false);
  expect(changed({ ...answer, languageCode: "" })).toBe(false);
  expect(changed({ ...answer, selectedOptionIds: [] })).toBe(false);
  expect(changed({ kind: "Coding", sourceCode: answer.sourceCode })).toBe(false);
});
