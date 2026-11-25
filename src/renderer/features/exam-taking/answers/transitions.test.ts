import { describe, expect, it } from "vitest";
import type { AttemptSnapshot } from "@shared/domain/attempt";
import { AnswerRecoveryRequired, type BackendAnswerRecord } from "./storage";
import { acceptedBaseline, type QuestionRecord } from "./record";
import { acknowledgeOperation, applyEdit, clearedOrCode, confirmConflicts, prepareFinal, publishedAnswers, queueUnsentDraft,
  storedJournalFits } from "./transitions";
import { cannotSave, failureStatus, isHalted, openedStatus } from "./status";
import { ApiFailure } from "@/api/client";

declare const __ATTEMPT_PROVIDER_CASES__: { cases: { name: string; response: string }[] };
const read = (name: string) => JSON.parse(__ATTEMPT_PROVIDER_CASES__.cases.find(c => c.name === name)!.response).data as AttemptSnapshot;

const single = read("single-created");
const question = single.questions[0]!;
const qid = question.attemptQuestionId;
const [a, b] = question.options.map(o => o.optionId) as [string, string];
const coding = read("coding-created");
const codingQuestion = coding.questions.find(q => q.questionType === "Coding")!;

const journal = (snapshot: AttemptSnapshot, change: Partial<QuestionRecord> = {}, id = snapshot.questions[0]!.attemptQuestionId): BackendAnswerRecord => ({
  version: 3, candidateId: "c", attemptId: snapshot.attemptId, editSequence: 0,
  questions: snapshot.questions.map(q => ({ questionId: q.attemptQuestionId, accepted: acceptedBaseline(undefined), draft: null, pending: null,
    ...(q.attemptQuestionId === id ? change : {}) })),
});
const savedAs = (option: string): QuestionRecord["accepted"] =>
  ({ revision: 1, selectedOptionIds: [option], lastOperationId: "11111111-1111-4111-8111-111111111111" });
const question0 = (record: BackendAnswerRecord) => record.questions[0]!;

describe("an edit", () => {
  it("drafts a choice with an operation against the accepted revision, and counts the edit", () => {
    const outcome = applyEdit(journal(single), single, qid, [a]);
    expect(outcome.kind).toBe("drafted");
    const next = (outcome as { next: BackendAnswerRecord }).next;
    expect(next.editSequence).toBe(1);
    expect(question0(next)).toMatchObject({ draft: { editId: 1, selectedOptionIds: [a] }, pending: { editId: 1, baseRevision: 0, revision: 1 } });
  });
  it("drafts behind an operation in flight without replacing it", () => {
    const first = (applyEdit(journal(single), single, qid, [a]) as { next: BackendAnswerRecord }).next;
    const second = (applyEdit(first, single, qid, [b]) as { next: BackendAnswerRecord }).next;
    expect(question0(second)).toMatchObject({ draft: { editId: 2, selectedOptionIds: [b] }, pending: question0(first).pending });
  });
  it("ignores a value the question cannot hold, and a question not on the paper", () => {
    expect(applyEdit(journal(single), single, qid, ["not-an-option"])).toEqual({ kind: "ignored" });
    expect(applyEdit(journal(single), single, "elsewhere", [a])).toEqual({ kind: "ignored" });
  });
  it("ignores clearing a question that is already unanswered", () => {
    expect(applyEdit(journal(single), single, qid, [])).toEqual({ kind: "ignored" });
  });
  it("drops a draft the exam service never received instead of sending a clear", () => {
    const outcome = applyEdit(journal(single, { draft: { editId: 1, selectedOptionIds: [a] } }), single, qid, []);
    expect(outcome.kind).toBe("dropped");
    expect(question0((outcome as { next: BackendAnswerRecord }).next)).toMatchObject({ draft: null, pending: null });
  });
  it("sends a clear of a saved answer as the next revision", () => {
    const outcome = applyEdit(journal(single, { accepted: savedAs(a) }), single, qid, []);
    expect(question0((outcome as { next: BackendAnswerRecord }).next).pending).toMatchObject({ baseRevision: 1, revision: 2,
      answer: { selectedOptionIds: [] } });
  });
  it("does not resend an unchanged program", () => {
    const program = { sourceCode: "int main(){}", languageCode: codingQuestion.coding!.languageCode };
    const once = (applyEdit(journal(coding, {}, codingQuestion.attemptQuestionId), coding, codingQuestion.attemptQuestionId, program) as { next: BackendAnswerRecord }).next;
    expect(applyEdit(once, coding, codingQuestion.attemptQuestionId, program)).toEqual({ kind: "ignored" });
  });
  it("leaves the journal it was given untouched", () => {
    const record = journal(single);
    const before = structuredClone(record);
    applyEdit(record, single, qid, [a]);
    expect(record).toEqual(before);
  });
});

describe("clearing and programs", () => {
  it("clears a choice to the empty selection", () => {
    expect(clearedOrCode(journal(single), single, qid, undefined)).toEqual([]);
  });
  it("gives a program the question's runtime, and refuses a program for a choice question", () => {
    expect(clearedOrCode(journal(coding), coding, codingQuestion.attemptQuestionId, "x"))
      .toEqual({ sourceCode: "x", languageCode: codingQuestion.coding!.languageCode });
    expect(clearedOrCode(journal(single), single, qid, "x")).toBeNull();
    expect(clearedOrCode(journal(single), single, "elsewhere", undefined)).toBeNull();
  });
});

describe("sending", () => {
  it("queues the first draft with no operation in flight, and nothing when there is none", () => {
    const next = queueUnsentDraft(journal(single, { accepted: savedAs(a), draft: { editId: 3, selectedOptionIds: [b] } }), single);
    expect(question0(next!).pending).toMatchObject({ editId: 3, baseRevision: 1, revision: 2, answer: { selectedOptionIds: [b] } });
    expect(queueUnsentDraft(journal(single), single)).toBeNull();
  });
  it("makes an accepted operation the baseline and settles its draft", () => {
    const sent = (applyEdit(journal(single), single, qid, [a]) as { next: BackendAnswerRecord }).next;
    const operation = question0(sent).pending!;
    expect(question0(acknowledgeOperation(sent, qid, operation, 1)!)).toEqual({ questionId: qid, draft: null, pending: null,
      accepted: { revision: 1, selectedOptionIds: [a], lastOperationId: operation.operationId } });
  });
  it("keeps a newer draft when an older operation is accepted", () => {
    const first = (applyEdit(journal(single), single, qid, [a]) as { next: BackendAnswerRecord }).next;
    const operation = question0(first).pending!;
    const second = (applyEdit(first, single, qid, [b]) as { next: BackendAnswerRecord }).next;
    expect(question0(acknowledgeOperation(second, qid, operation, 1)!)).toMatchObject({ pending: null, draft: { editId: 2 } });
  });
  it("needs recovery for an acknowledgment of another operation or revision", () => {
    const sent = (applyEdit(journal(single), single, qid, [a]) as { next: BackendAnswerRecord }).next;
    const operation = question0(sent).pending!;
    expect(acknowledgeOperation(sent, qid, operation, 2)).toBeNull();
    expect(acknowledgeOperation(sent, qid, { ...operation, operationId: "22222222-2222-4222-8222-222222222222" }, 1)).toBeNull();
  });
});

describe("submission", () => {
  it("gives every unsent draft its operation and lists the final answers without edit ids", () => {
    const { next, operations } = prepareFinal(journal(single, { draft: { editId: 1, selectedOptionIds: [a] } }), single);
    expect(question0(next).pending).toBeTruthy();
    expect(operations).toEqual([{ attemptQuestionId: qid, operationId: question0(next).pending!.operationId, baseRevision: 0, revision: 1,
      answer: question0(next).pending!.answer }]);
  });
  it("refuses while a newer edit waits behind an operation in flight", () => {
    const first = (applyEdit(journal(single), single, qid, [a]) as { next: BackendAnswerRecord }).next;
    const second = (applyEdit(first, single, qid, [b]) as { next: BackendAnswerRecord }).next;
    expect(() => prepareFinal(second, single)).toThrow(AnswerRecoveryRequired);
  });
});

describe("conflicts", () => {
  it("turns a conflicting operation into a draft to send again, keeping a newer draft", () => {
    const sent = (applyEdit(journal(single), single, qid, [a]) as { next: BackendAnswerRecord }).next;
    expect(question0(confirmConflicts(sent, new Set([qid])))).toMatchObject({ pending: null, draft: { editId: 1, selectedOptionIds: [a] } });
    const newer = (applyEdit(sent, single, qid, [b]) as { next: BackendAnswerRecord }).next;
    expect(question0(confirmConflicts(newer, new Set([qid])))).toMatchObject({ pending: null, draft: { editId: 2, selectedOptionIds: [b] } });
    expect(confirmConflicts(sent, new Set())).toEqual(sent);
  });
});

describe("reading a journal", () => {
  it("publishes the newest answer of answered questions only", () => {
    expect(publishedAnswers(journal(single), single)).toEqual({});
    expect(publishedAnswers(journal(single, { accepted: savedAs(a), draft: { editId: 1, selectedOptionIds: [b] } }), single)).toEqual({ [qid]: b });
    expect(publishedAnswers(journal(single, { accepted: savedAs(a), draft: { editId: 1, selectedOptionIds: [] } }), single)).toEqual({});
  });
  it("accepts only a stored journal of this candidate, attempt and paper with values its questions hold", () => {
    expect(storedJournalFits(journal(single), single, "c")).toBe(true);
    expect(storedJournalFits(journal(single), single, "someone-else")).toBe(false);
    expect(storedJournalFits({ ...journal(single), attemptId: "other" }, single, "c")).toBe(false);
    expect(storedJournalFits({ ...journal(single), questions: [] }, single, "c")).toBe(false);
    expect(storedJournalFits(journal(single, { draft: { editId: 1, selectedOptionIds: ["not-an-option"] } }), single, "c")).toBe(false);
    expect(storedJournalFits(journal(single, { questionId: "elsewhere" }), single, "c")).toBe(false);
  });
});

describe("status", () => {
  it("halts editing and sending only for states the student or a recovery must settle", () => {
    expect((["storage-error", "recovery-required", "conflict", "auth-required"] as const).every(isHalted)).toBe(true);
    expect((["saved", "saving", "offline", "hydrating", "reconciling", "finalized"] as const).some(isHalted)).toBe(false);
    expect(cannotSave("offline") && cannotSave("finalized") && !cannotSave("saving") && !cannotSave("reconciling")).toBe(true);
  });
  it("opens finalized, in conflict, saving a draft, or saved, in that order", () => {
    const drafted = journal(single, { draft: { editId: 1, selectedOptionIds: [a] } });
    expect(openedStatus(true, new Set([qid]), drafted)).toBe("finalized");
    expect(openedStatus(false, new Set([qid]), drafted)).toBe("conflict");
    expect(openedStatus(false, new Set(), drafted)).toBe("saving");
    expect(openedStatus(false, new Set(), journal(single))).toBe("saved");
  });
  it("words an unknown outcome by its cause, and keeps a storage error", () => {
    const signedOut = new ApiFailure({ kind: "unauthorized" } as ConstructorParameters<typeof ApiFailure>[0]);
    expect(failureStatus(signedOut, "saving", false, true)).toBe("auth-required");
    expect(failureStatus(new TypeError("lost"), "saving", true, true)).toBe("offline");
    expect(failureStatus(new TypeError("lost"), "saving", true, false)).toBe("hydrating");
    expect(failureStatus(new TypeError("lost"), "saving", false, true)).toBe("recovery-required");
    expect(failureStatus(signedOut, "storage-error", false, true)).toBe("storage-error");
  });
});
