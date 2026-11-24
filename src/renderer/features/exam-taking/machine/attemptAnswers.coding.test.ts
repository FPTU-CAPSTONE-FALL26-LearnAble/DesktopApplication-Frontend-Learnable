import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { AttemptSnapshot } from "@shared/domain/attempt";
import { serverClock } from "@/lib/time/serverClock";
import { createBackendAnswerStorage } from "../persistence/backendAnswerStorage";
import { CodeNotSaved, openAttemptAnswers } from "./attemptAnswers";

type Uuid = ReturnType<typeof crypto.randomUUID>;
interface CodingSave { operationId: Uuid; baseRevision: number; revision: number; answer: { kind: "Coding"; sourceCode: string; languageCode: string } }
declare const __ATTEMPT_PROVIDER_CASES__: { cases: { name: string; response: string; status: number; request?: unknown }[] };
const wire = (name: string) => __ATTEMPT_PROVIDER_CASES__.cases.find(c => c.name === name)!;
const created = () => JSON.parse(wire("coding-created").response).data as AttemptSnapshot;
const saved = () => JSON.parse(wire("coding-snapshot").response).data as AttemptSnapshot;
const coding = (snapshot: AttemptSnapshot) => snapshot.questions.find(q => q.questionType === "Coding")!;
const save = () => wire("coding-save").request as CodingSave;
/** The provider's acknowledgment of the Coding save, as the acknowledgment of `operationId` at `revision`. */
const acknowledgment = (operationId: string, revision: number) => {
  const envelope = JSON.parse(wire("coding-save").response);
  Object.assign(envelope.data, { operationId, acceptedRevision: revision });
  return JSON.stringify(envelope);
};
const puts = (fetcher: ReturnType<typeof vi.fn<typeof fetch>>) =>
  fetcher.mock.calls.filter(([, init]) => init?.method === "PUT").map(([url, init]) => [String(url), JSON.parse(String(init?.body))]);
beforeEach(() => {
  vi.stubGlobal("indexedDB", new IDBFactory());
  serverClock.sync(created().serverNow, Date.now(), Date.now());
});
afterEach(() => { localStorage.clear(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

it("saves a program as the provider's Coding answer, in the question's own runtime, and gives the revision a run tests", async () => {
  const data = created(), question = coding(data), request = save();
  vi.spyOn(crypto, "randomUUID").mockReturnValue(request.operationId);
  const fetcher = vi.fn<typeof fetch>(async () => new Response(wire("coding-save").response));
  vi.stubGlobal("fetch", fetcher);
  const answers = await openAttemptAnswers(data, "coding-save");
  try {
    answers.setCode(question.attemptQuestionId, request.answer.sourceCode);
    await expect(answers.savedRevision(question.attemptQuestionId, request.answer.sourceCode)).resolves.toBe(1);
    expect(puts(fetcher)).toEqual([[`/api/v1/exam-attempts/${data.attemptId}/answers/${question.attemptQuestionId}`,
      { ...request, answer: { ...request.answer, languageCode: question.coding!.languageCode } }]]);
    expect(answers.getState()).toEqual({ status: "saved", answers: { [question.attemptQuestionId]: request.answer.sourceCode } });
    expect(createBackendAnswerStorage("coding-save", data.attemptId).read()?.questions.find(q => q.questionId === question.attemptQuestionId)?.accepted)
      .toEqual({ revision: 1, selectedOptionIds: [], code: { sourceCode: request.answer.sourceCode, languageCode: question.coding!.languageCode },
        lastOperationId: request.operationId });
  } finally { answers.close(); }
});

it("resumes a saved program, keeps its runtime for the next save, and does not send an unchanged one", async () => {
  const data = saved(), question = coding(data), program = data.answers[0].answer;
  const operationId = crypto.randomUUID();
  vi.spyOn(crypto, "randomUUID").mockReturnValue(operationId);
  const fetcher = vi.fn<typeof fetch>(async () => new Response(acknowledgment(operationId, 2)));
  vi.stubGlobal("fetch", fetcher);
  const answers = await openAttemptAnswers(data, "coding-resume");
  try {
    expect(answers.getState().answers).toEqual({ [question.attemptQuestionId]: program.sourceCode });
    answers.setCode(question.attemptQuestionId, program.sourceCode);
    await expect(answers.savedRevision(question.attemptQuestionId, program.sourceCode!)).resolves.toBe(1);
    expect(fetcher).not.toHaveBeenCalled();
    const edited = program.sourceCode!.replace("a + b", "b + a");
    answers.setCode(question.attemptQuestionId, edited);
    await expect(answers.savedRevision(question.attemptQuestionId, edited)).resolves.toBe(2);
    expect(puts(fetcher).map(([, body]) => body)).toEqual([{ operationId, baseRevision: 1, revision: 2,
      answer: { kind: "Coding", sourceCode: edited, languageCode: program.languageCode } }]);
  } finally { answers.close(); }
});

it("clears a saved program with an empty one when it goes back to the starter code, and refuses to run it", async () => {
  const data = saved(), question = coding(data), program = data.answers[0].answer;
  const operationId = crypto.randomUUID();
  vi.spyOn(crypto, "randomUUID").mockReturnValue(operationId);
  const fetcher = vi.fn<typeof fetch>(async () => new Response(acknowledgment(operationId, 2)));
  vi.stubGlobal("fetch", fetcher);
  const answers = await openAttemptAnswers(data, "coding-clear");
  try {
    answers.setCode(question.attemptQuestionId, undefined);
    await expect(answers.savedRevision(question.attemptQuestionId, question.coding!.starterCode)).rejects.toBeInstanceOf(CodeNotSaved);
    await vi.waitFor(() => expect(answers.getState()).toEqual({ status: "saved", answers: {} }));
    expect(puts(fetcher).map(([, body]) => body.answer)).toEqual([{ kind: "Coding", sourceCode: "", languageCode: program.languageCode }]);
  } finally { answers.close(); }
});

it("sends nothing for a program that was never saved and is left as the starter code", async () => {
  const data = created(), question = coding(data);
  const fetcher = vi.fn<typeof fetch>();
  vi.stubGlobal("fetch", fetcher);
  const answers = await openAttemptAnswers(data, "coding-untouched");
  try {
    answers.setCode(question.attemptQuestionId, undefined);
    answers.clear(question.attemptQuestionId);
    await expect(answers.savedRevision(question.attemptQuestionId, question.coding!.starterCode)).rejects.toBeInstanceOf(CodeNotSaved);
    expect(fetcher).not.toHaveBeenCalled();
    expect(answers.getState().answers).toEqual({});
  } finally { answers.close(); }
});

it("keeps a program whose save was lost in the journal, and refuses to run it until it is saved", async () => {
  const data = created(), question = coding(data), request = save();
  vi.spyOn(crypto, "randomUUID").mockReturnValue(request.operationId);
  vi.stubGlobal("fetch", vi.fn<typeof fetch>(async () => { throw new TypeError("lost"); }));
  const answers = await openAttemptAnswers(data, "coding-lost");
  try {
    answers.setCode(question.attemptQuestionId, request.answer.sourceCode);
    await expect(answers.savedRevision(question.attemptQuestionId, request.answer.sourceCode)).rejects.toBeInstanceOf(CodeNotSaved);
    expect(answers.getState().answers).toEqual({ [question.attemptQuestionId]: request.answer.sourceCode });
    const journal = createBackendAnswerStorage("coding-lost", data.attemptId).read()!.questions.find(q => q.questionId === question.attemptQuestionId)!;
    expect(journal.draft?.code?.sourceCode).toBe(request.answer.sourceCode);
    expect(journal.pending?.answer).toEqual({ kind: "Coding", sourceCode: request.answer.sourceCode, languageCode: question.coding!.languageCode });
  } finally { answers.close(); }
});

it("refuses a journal holding a program in a runtime the question does not allow", async () => {
  const data = created(), question = coding(data);
  const storage = createBackendAnswerStorage("coding-runtime", data.attemptId);
  const first = await openAttemptAnswers(data, "coding-runtime", storage);
  first.close();
  const record = storage.read()!;
  const entry = record.questions.find(q => q.questionId === question.attemptQuestionId)!;
  record.editSequence = 1;
  entry.draft = { editId: 1, selectedOptionIds: [], code: { sourceCode: "print(1)", languageCode: "python3" } };
  storage.write(record);
  const reopened = await openAttemptAnswers(data, "coding-runtime", storage);
  try { expect(reopened.getState().status).toBe("recovery-required"); }
  finally { reopened.close(); }
});
