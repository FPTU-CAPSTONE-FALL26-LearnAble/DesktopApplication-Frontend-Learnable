import type { AttemptSnapshot } from "@shared/domain/attempt";
import type { AttemptService } from "../machine/attemptService";
import { AnswerRecoveryRequired, type BackendAnswerRecord } from "../persistence/backendAnswerStorage";
import { rulesFor, type QuestionTypeRules } from "../question-types/rules";
import { canonical, payloadValue, sameValue, sideValue, type AnswerValue } from "../question-types/value";

/**
 * The answer journal's pure rules: what a question's newest intent is, how an edit becomes an operation, and how a
 * journal is reconciled with a fresh snapshot of the attempt. Nothing here stores, sends or schedules.
 */
export type QuestionRecord = BackendAnswerRecord["questions"][number];
/** The newest intent for a question: a draft, else the operation in flight, else what the exam service accepted. */
export const newest = (q: QuestionRecord): AnswerValue => q.draft ? sideValue(q.draft) : q.pending ? payloadValue(q.pending.answer) : sideValue(q.accepted);
export function createAnswerOperation(edit: NonNullable<QuestionRecord["draft"]>, baseRevision: number, rules: QuestionTypeRules): NonNullable<QuestionRecord["pending"]> {
  return { editId: edit.editId, operationId: crypto.randomUUID(), baseRevision, revision: baseRevision + 1, answer: rules.toPayload(edit) };
}
/** The rules of a question the journal holds; the journal only ever holds the paper's own questions. */
export const rulesOf = (snapshot: AttemptSnapshot, questionId: string) =>
  rulesFor(snapshot.questions.find(q => q.attemptQuestionId === questionId)!);
export const acceptedBaseline = (saved: AttemptSnapshot["answers"][number] | undefined): QuestionRecord["accepted"] => {
  const answer = saved?.answer;
  return { revision: saved?.revision ?? 0, selectedOptionIds: canonical(answer?.selectedOptionIds ?? []),
    ...(answer ? rulesFor({ questionType: answer.kind }).savedFields(answer) : {}), lastOperationId: saved?.lastOperationId ?? null };
};

export function mergeRecoveredAnswers(record: BackendAnswerRecord, fresh: AttemptSnapshot,
  operations: Map<string, Awaited<ReturnType<AttemptService["answerOperationStatus"]>>>) {
  const next = structuredClone(record);
  const conflicts = new Set<string>();
  for (const q of next.questions) {
    const baseline = acceptedBaseline(fresh.answers.find(a => a.attemptQuestionId === q.questionId));
    if (baseline.revision < q.accepted.revision) throw new AnswerRecoveryRequired();
    const op = q.pending;
    if (op) {
      // A selection created during these reads has not been sent yet.
      const result = operations.get(op.operationId);
      const matches = baseline.revision === op.revision && baseline.lastOperationId === op.operationId
        && sameValue(sideValue(baseline), payloadValue(op.answer));
      if (result?.found && (result.acceptedRevision !== op.revision || baseline.revision < op.revision)) throw new AnswerRecoveryRequired();
      if (matches || (result?.found && baseline.revision > op.revision && q.draft?.editId === op.editId)) {
        q.pending = null;
        if (q.draft?.editId === op.editId) q.draft = null;
      } else if (result?.found || baseline.revision !== op.baseRevision || baseline.lastOperationId !== q.accepted.lastOperationId
        || !sameValue(sideValue(baseline), sideValue(q.accepted))) conflicts.add(q.questionId);
      // Negative lookup + unchanged authoritative baseline permits only identical replay.
    } else if (q.draft && baseline.revision !== q.accepted.revision) {
      q.pending = createAnswerOperation(q.draft, q.accepted.revision, rulesOf(fresh, q.questionId));
      conflicts.add(q.questionId);
    }
    q.accepted = baseline;
  }
  return { next, conflicts };
}
