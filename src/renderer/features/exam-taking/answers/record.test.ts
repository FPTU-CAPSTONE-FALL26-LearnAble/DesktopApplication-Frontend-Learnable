import { describe, expect, it } from "vitest";
import type { AttemptSnapshot } from "@shared/domain/attempt";
import { AnswerRecoveryRequired, type BackendAnswerRecord } from "../persistence/backendAnswerStorage";
import { acceptedBaseline, mergeRecoveredAnswers, newest, type QuestionRecord } from "./record";

declare const __ATTEMPT_PROVIDER_CASES__: { cases: { name: string; response: string }[] };
const snapshot = () => JSON.parse(__ATTEMPT_PROVIDER_CASES__.cases.find(c => c.name === "single-created")!.response).data as AttemptSnapshot;

const data = snapshot();
const question = data.questions[0]!;
const [a, b] = question.options.map(o => o.optionId);
const op1 = "11111111-1111-4111-8111-111111111111";
const op2 = "22222222-2222-4222-8222-222222222222";
const unanswered: QuestionRecord["accepted"] = { revision: 0, selectedOptionIds: [], lastOperationId: null };

const journal = (q: Partial<QuestionRecord>): BackendAnswerRecord => ({
  version: 3, candidateId: "c", attemptId: data.attemptId, editSequence: 1,
  questions: [{ questionId: question.attemptQuestionId, accepted: unanswered, draft: null, pending: null, ...q }],
});
const served = (revision: number, lastOperationId: string, selectedOptionIds: string[]): AttemptSnapshot => ({
  ...data, answers: [{ attemptQuestionId: question.attemptQuestionId, revision, lastOperationId, serverSavedAt: data.serverNow,
    answer: { kind: question.questionType, selectedOptionIds, text: null } }] as AttemptSnapshot["answers"],
});
const sending = (selection: string[]): QuestionRecord["pending"] => ({ editId: 1, operationId: op1, baseRevision: 0, revision: 1,
  answer: { kind: question.questionType, selectedOptionIds: selection } as NonNullable<QuestionRecord["pending"]>["answer"] });

describe("a question's newest intent", () => {
  it("prefers a draft, then the operation in flight, then what the service accepted", () => {
    const accepted = { ...unanswered, revision: 1, selectedOptionIds: [a!], lastOperationId: op2 };
    expect(newest({ questionId: "q", accepted, pending: null, draft: null })).toEqual([a]);
    expect(newest({ questionId: "q", accepted, pending: sending([b!]), draft: null })).toEqual([b]);
    expect(newest({ questionId: "q", accepted, pending: sending([b!]), draft: { editId: 2, selectedOptionIds: [] } })).toEqual([]);
  });
  it("reads an unanswered question as revision 0", () => {
    expect(acceptedBaseline(undefined)).toEqual(unanswered);
  });
});

describe("reconciling the journal with a fresh snapshot", () => {
  it("settles an operation the service shows as applied, with its draft", () => {
    const { next, conflicts } = mergeRecoveredAnswers(journal({ pending: sending([a!]), draft: { editId: 1, selectedOptionIds: [a!] } }),
      served(1, op1, [a!]), new Map());
    expect(next.questions[0]).toMatchObject({ pending: null, draft: null, accepted: { revision: 1, lastOperationId: op1 } });
    expect(conflicts.size).toBe(0);
  });
  it("keeps an operation the service has not seen against an unchanged baseline, for identical replay", () => {
    const record = journal({ pending: sending([a!]) });
    const { next, conflicts } = mergeRecoveredAnswers(record, data,
      new Map([[op1, { operationId: op1, found: false, operationType: null, acceptedRevision: null, processedAt: null }]]));
    expect(next.questions[0]!.pending).toEqual(record.questions[0]!.pending);
    expect(conflicts.size).toBe(0);
  });
  it("marks a conflict when the service moved on under an unsent operation", () => {
    const { conflicts } = mergeRecoveredAnswers(journal({ pending: sending([a!]) }), served(1, op2, [b!]), new Map());
    expect([...conflicts]).toEqual([question.attemptQuestionId]);
  });
  it("rebases a draft onto the journal's revision when the service moved on, and marks a conflict", () => {
    const { next, conflicts } = mergeRecoveredAnswers(journal({ draft: { editId: 1, selectedOptionIds: [a!] } }), served(1, op2, [b!]), new Map());
    expect(next.questions[0]!.pending).toMatchObject({ editId: 1, baseRevision: 0, revision: 1 });
    expect(next.questions[0]!.accepted).toMatchObject({ revision: 1, selectedOptionIds: [b] });
    expect([...conflicts]).toEqual([question.attemptQuestionId]);
  });
  it("needs recovery when the service is behind what the journal saw accepted", () => {
    const record = journal({ accepted: { revision: 2, selectedOptionIds: [a!], lastOperationId: op1 } });
    expect(() => mergeRecoveredAnswers(record, served(1, op2, [a!]), new Map())).toThrow(AnswerRecoveryRequired);
  });
  it("leaves the journal it was given untouched", () => {
    const record = journal({ pending: sending([a!]) });
    const before = structuredClone(record);
    mergeRecoveredAnswers(record, served(1, op1, [a!]), new Map());
    expect(record).toEqual(before);
  });
});
