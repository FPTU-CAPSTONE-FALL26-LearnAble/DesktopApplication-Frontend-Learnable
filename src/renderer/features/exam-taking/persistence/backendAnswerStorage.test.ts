import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { AnswerRecoveryRequired, createBackendAnswerStorage, type BackendAnswerRecord } from "./backendAnswerStorage";
import { openAnswerStorage } from "@/lib/autosave/answerStorage";

const attemptId = "10000000-0000-4000-8000-000000000001";
const questionId = "10000000-0000-4000-8000-000000000002";
const optionId = "10000000-0000-4000-8000-000000000003";
const record = (): BackendAnswerRecord => ({ version: 3, candidateId: "student", attemptId, editSequence: 1,
  questions: [{ questionId, accepted: { revision: 4, selectedOptionIds: [optionId], lastOperationId: "10000000-0000-4000-8000-000000000004" },
    draft: { editId: 1, selectedOptionIds: [optionId] }, pending: { editId: 1, operationId: "10000000-0000-4000-8000-000000000005",
      baseRevision: 4, revision: 5, answer: { kind: "Single", selectedOptionIds: [optionId] } } }] });
beforeEach(() => vi.stubGlobal("indexedDB", new IDBFactory()));
afterEach(() => { localStorage.clear(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

it("round-trips immutable pending operations without mixing account or attempt records", () => {
  const storage = createBackendAnswerStorage("student", attemptId);
  const value = record();
  storage.write(value);
  expect(createBackendAnswerStorage("student", attemptId).read()).toEqual(value);
  expect(createBackendAnswerStorage("other", attemptId).read()).toBeNull();
  expect(createBackendAnswerStorage("student", questionId).read()).toBeNull();
});

it.each(["invalid json", JSON.stringify({ ...record(), version: 0 }), JSON.stringify({ ...record(), candidateId: "other" }), JSON.stringify({ ...record(), attemptId: questionId })])("retains unverifiable record bytes without resetting them: %s", raw => {
  const key = `learnable.exam.answers.v1:${JSON.stringify(["student", attemptId])}`;
  localStorage.setItem(key, raw);
  expect(() => createBackendAnswerStorage("student", attemptId).read()).toThrow(AnswerRecoveryRequired);
  expect(localStorage.getItem(key)).toBe(raw);
});

it("leaves the existing record intact when an atomic replacement cannot be persisted", () => {
  const storage = createBackendAnswerStorage("student", attemptId);
  const original = record();
  storage.write(original);
  vi.spyOn(Storage.prototype, "setItem").mockImplementationOnce(() => { throw new DOMException("Quota", "QuotaExceededError"); });
  expect(() => storage.write({ ...original, editSequence: 2 })).toThrow("Quota");
  expect(storage.read()).toEqual(original);
});

it("retains provisional legacy rows and refuses guessed conversion while ignoring another authenticated account", async () => {
  const legacy = await openAnswerStorage("student", attemptId);
  const row = { key: JSON.stringify(["student", attemptId, questionId]), candidateId: "student", sessionId: attemptId,
    questionId, optionId, updatedAt: "2026-11-08T00:00:00Z", revision: "local-edit-uuid", synced: 1 as const };
  await legacy.put(row);
  await expect(createBackendAnswerStorage("student", attemptId).checkLegacy()).rejects.toThrow(AnswerRecoveryRequired);
  await expect(createBackendAnswerStorage("other", attemptId).checkLegacy()).resolves.toBeUndefined();
  expect(await legacy.read()).toEqual([row]);
  legacy.close();
});

it.each(["unsent", "invalid-question", "invalid-revision", "invalid-timestamp"])("retains %s legacy records through repeated startup without changing their UUID revision", async kind => {
  const legacy = await openAnswerStorage("student", attemptId);
  const row = { key: JSON.stringify(["student", attemptId, questionId]), candidateId: "student", sessionId: attemptId,
    questionId: kind === "invalid-question" ? "unknown" : questionId, optionId,
    updatedAt: kind === "invalid-timestamp" ? "invalid" : "2026-11-08T00:00:00Z",
    revision: kind === "invalid-revision" ? "" : "10000000-0000-4000-8000-000000000004", synced: 0 as const };
  await legacy.put(row);
  for (let startup = 0; startup < 2; startup++) {
    await expect(createBackendAnswerStorage("student", attemptId).checkLegacy()).rejects.toThrow(AnswerRecoveryRequired);
    expect(createBackendAnswerStorage("student", attemptId).read()).toBeNull();
    expect(await legacy.read()).toEqual([row]);
  }
  await expect(createBackendAnswerStorage("student", questionId).checkLegacy()).resolves.toBeUndefined();
  legacy.close();
});

it("reads a journal written before multiple-response answers as the same one-option selections", () => {
  const key = `learnable.exam.answers.v1:${JSON.stringify(["student", attemptId])}`;
  const { accepted, draft, ...question } = record().questions[0];
  localStorage.setItem(key, JSON.stringify({ ...record(), version: 1, questions: [{ ...question,
    accepted: { revision: accepted.revision, optionId, lastOperationId: accepted.lastOperationId }, draft: { editId: draft!.editId, optionId } }] }));
  expect(createBackendAnswerStorage("student", attemptId).read()).toEqual(record());
  const cleared = { ...record(), version: 1, editSequence: 0, questions: [{ questionId, accepted: { revision: 0, optionId: null, lastOperationId: null }, draft: null, pending: null }] };
  localStorage.setItem(key, JSON.stringify(cleared));
  expect(createBackendAnswerStorage("student", attemptId).read()?.questions[0].accepted).toEqual({ revision: 0, selectedOptionIds: [], lastOperationId: null });
});

it("round-trips an essay's text exactly, and reads a version 2 journal as version 3 unchanged (T2)", () => {
  const key = `learnable.exam.answers.v1:${JSON.stringify(["student", attemptId])}`;
  const operationId = "10000000-0000-4000-8000-000000000006";
  const essay: BackendAnswerRecord = { version: 3, candidateId: "student", attemptId, editSequence: 1,
    questions: [{ questionId, accepted: { revision: 1, selectedOptionIds: [], text: " typed  as is ", lastOperationId: operationId },
      draft: { editId: 1, selectedOptionIds: [], text: "" },
      pending: { editId: 1, operationId: "10000000-0000-4000-8000-000000000007", baseRevision: 1, revision: 2, answer: { kind: "Essay", text: "" } } }] };
  createBackendAnswerStorage("student", attemptId).write(essay);
  expect(createBackendAnswerStorage("student", attemptId).read()).toEqual(essay);
  localStorage.setItem(key, JSON.stringify({ ...record(), version: 2 }));
  expect(createBackendAnswerStorage("student", attemptId).read()).toEqual(record());
});

it.each([
  ["text and a selection", { revision: 4, selectedOptionIds: [optionId], text: "both", lastOperationId: "10000000-0000-4000-8000-000000000004" }],
  ["text and a program", { revision: 4, selectedOptionIds: [], text: "both", code: { sourceCode: "x", languageCode: "c-gcc" }, lastOperationId: "10000000-0000-4000-8000-000000000004" }],
  ["text before any save", { revision: 0, selectedOptionIds: [], text: "", lastOperationId: null }],
])("refuses a journal side holding %s (T2)", (_name, accepted) => {
  const value = { ...record(), questions: [{ questionId, accepted, draft: null, pending: null }] } as BackendAnswerRecord;
  expect(() => createBackendAnswerStorage("student", attemptId).write(value)).toThrow(AnswerRecoveryRequired);
});
