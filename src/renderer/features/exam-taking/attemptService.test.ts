import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { AttemptSnapshot } from "@shared/domain/attempt";
import { serverClock } from "@/lib/time/serverClock";
import { openAttemptAnswers } from "./answers/openAttemptAnswers";
import { openBackendSubmission } from "./submission/openBackendSubmission";
import type { AttemptService } from "./attemptService";

declare const __ATTEMPT_PROVIDER_CASES__: { cases: { name: string; response: string }[] };
const snapshot = () => JSON.parse(__ATTEMPT_PROVIDER_CASES__.cases.find(c => c.name === "single-created")!.response).data as AttemptSnapshot;
const unused = () => { throw new Error("not expected in this test"); };
const fakeService = (overrides: Partial<AttemptService> = {}): AttemptService => ({
  getAttempt: vi.fn(unused), answerOperationStatus: vi.fn(unused), saveAnswer: vi.fn(unused),
  submissionOperationStatus: vi.fn(unused), submit: vi.fn(unused), ...overrides,
});

beforeEach(() => {
  vi.stubGlobal("indexedDB", new IDBFactory());
  serverClock.sync(snapshot().serverNow, Date.now(), Date.now());
  // Nothing may reach the network: the port is the only way out.
  vi.stubGlobal("fetch", vi.fn(() => { throw new Error("fetch called"); }));
});
afterEach(() => { localStorage.clear(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

it("saves an answer through the service it is given, not the API module", async () => {
  const data = snapshot();
  const question = data.questions[0]!;
  const optionId = question.options[0]!.optionId;
  const saveAnswer = vi.fn<AttemptService["saveAnswer"]>(async (attemptId, attemptQuestionId, operation) => ({
    attemptId, attemptQuestionId, operationId: operation.operationId, acceptedRevision: operation.revision,
    deadlineAt: data.deadlineAt, status: "Active", serverSavedAt: data.serverNow,
  }) as Awaited<ReturnType<AttemptService["saveAnswer"]>>);
  const answers = await openAttemptAnswers(data, "port-answers", undefined, true, undefined, fakeService({ saveAnswer }));
  answers.select(question.attemptQuestionId, optionId);
  await vi.waitFor(() => expect(answers.getState().status).toBe("saved"));
  expect(saveAnswer).toHaveBeenCalledWith(data.attemptId, question.attemptQuestionId,
    expect.objectContaining({ answer: { kind: question.questionType, selectedOptionIds: [optionId] } }));
  expect(answers.getState().answers).toEqual({ [question.attemptQuestionId]: optionId });
  answers.close();
});

it("submits through the service it is given", async () => {
  const data = snapshot();
  const answers = await openAttemptAnswers(data, "port-submission", undefined, true, undefined, fakeService());
  const submit = vi.fn<AttemptService["submit"]>(async () => { throw new Error("service refused"); });
  const submission = openBackendSubmission(data, "port-submission", answers, undefined, fakeService({ submit }));
  await submission.request();
  expect(submit).toHaveBeenCalledWith(data.attemptId, data.deadlineAt, expect.objectContaining({ finalAnswers: [] }));
  expect(submission.getState()).toMatchObject({ phase: "recovery-required", error: "unconfirmed" });
  submission.close();
  answers.close();
});
