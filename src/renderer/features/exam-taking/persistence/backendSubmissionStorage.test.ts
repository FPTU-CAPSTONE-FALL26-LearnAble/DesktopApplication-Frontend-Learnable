import { afterEach, expect, it } from "vitest";
import { createBackendSubmissionStorage, type SubmissionJournal } from "./backendSubmissionStorage";
import type { AttemptSnapshot, SelectionAnswer, SubmissionRequest, SubmissionResult } from "@shared/domain/attempt";

declare const __ATTEMPT_PROVIDER_CASES__: { cases: { name: string; response: string; request: SubmissionRequest<SelectionAnswer> }[] };
const wire = (name: string) => __ATTEMPT_PROVIDER_CASES__.cases.find(c => c.name === name)!;
const snapshot = () => JSON.parse(wire("submission-start").response).data as AttemptSnapshot;
function journal(): SubmissionJournal & { request: SubmissionRequest<SelectionAnswer> } {
  const data = snapshot();
  return { version: 1, candidateId: "student", attemptId: data.attemptId, deadlineAt: data.deadlineAt,
    request: structuredClone(wire("submission-accepted").request), result: null };
}
afterEach(() => localStorage.clear());

it("roundtrips the immutable body and complete authoritative receipt across reopen, scoped to account and attempt", () => {
  const data = snapshot(), value = journal();
  const storage = createBackendSubmissionStorage("student", data);
  storage.write(value);
  expect(createBackendSubmissionStorage("student", data).read()).toEqual(value);
  const result = JSON.parse(wire("submission-accepted").response).data as SubmissionResult;
  storage.write({ ...value, result });
  expect(createBackendSubmissionStorage("student", data).read()).toEqual({ ...value, result });
  expect(createBackendSubmissionStorage("other-student", data).read()).toBeNull();
  expect(createBackendSubmissionStorage("student", { ...data, attemptId: crypto.randomUUID() }).read()).toBeNull();
});

it.each(["account", "attempt", "deadline", "question", "option", "revision", "receipt-manifest", "receipt-outcomes"])("preserves malformed %s data without overwriting or deleting it", invalid => {
  const data = snapshot(), value = journal();
  if (invalid === "account") value.candidateId = "other";
  if (invalid === "attempt") value.attemptId = crypto.randomUUID();
  if (invalid === "deadline") value.deadlineAt = "2099-01-01T00:00:00Z";
  if (invalid === "question") value.request.finalAnswers[0].attemptQuestionId = crypto.randomUUID();
  if (invalid === "option") value.request.finalAnswers[0].answer.selectedOptionIds = [crypto.randomUUID()];
  if (invalid === "revision") value.request.finalAnswers[0].baseRevision = 3;
  if (invalid.startsWith("receipt")) {
    value.result = JSON.parse(wire("submission-accepted").response).data;
    if (invalid === "receipt-manifest") value.result!.receipt.answerRevisions.push({ attemptQuestionId: crypto.randomUUID(), revision: 0 });
    else value.result!.finalAnswerResults = [];
  }
  const key = `learnable.exam.submission.v1:${JSON.stringify(["student", data.attemptId])}`;
  const raw = JSON.stringify(value); localStorage.setItem(key, raw);
  expect(() => createBackendSubmissionStorage("student", data).read()).toThrow();
  expect(localStorage.getItem(key)).toBe(raw);
});

it("leaves legacy and answer records untouched", () => {
  localStorage.setItem("learnable.attempt:legacy", "legacy data");
  localStorage.setItem("learnable.exam.answers.v1:legacy", "current answers");
  createBackendSubmissionStorage("student", snapshot()).write(journal());
  expect(localStorage.getItem("learnable.attempt:legacy")).toBe("legacy data");
  expect(localStorage.getItem("learnable.exam.answers.v1:legacy")).toBe("current answers");
});

it.each(["valid", "attempt", "deadline", "manifest", "revision", "digest"])("retains a recovered receipt without inventing submission outcomes: %s", invalid => {
  const data = JSON.parse(wire("single-conflict-snapshot").response).data as AttemptSnapshot;
  const receipt = JSON.parse(wire("single-finalized").response).data.receipt;
  if (invalid === "attempt") receipt.attemptId = crypto.randomUUID();
  if (invalid === "deadline") receipt.deadlineAt = "2099-01-01T00:00:00Z";
  if (invalid === "manifest") receipt.answerRevisions = [];
  if (invalid === "revision") receipt.answerRevisions[0].revision = 0;
  if (invalid === "digest") receipt.answerDigest = "bad";
  const value: SubmissionJournal = { version: 1, candidateId: "student", attemptId: data.attemptId,
    deadlineAt: data.deadlineAt, request: null, result: null, recoveredReceipt: receipt };
  const storage = createBackendSubmissionStorage("student", data);
  if (invalid === "valid") {
    storage.write(value);
    expect(createBackendSubmissionStorage("student", data).read()).toEqual(value);
  } else {
    expect(() => storage.write(value)).toThrow();
    expect(storage.read()).toBeNull();
  }
});
