import type { AttemptSnapshot } from "@shared/domain/attempt";
import { AnswerRecoveryRequired, type BackendAnswerRecord } from "./storage";
import { isPayloadFor, rulesFor } from "../question-types/rules";
import { canonical, isCode, isSelection, isUnanswered, payloadValue, sameValue, sideFields, sideValue, type AnswerValue } from "../question-types/value";
import { createAnswerOperation, newest, rulesOf, type QuestionRecord } from "./record";

/**
 * The answer journal's transitions: each takes the journal and an event and returns the journal to write next (or
 * says there is nothing to do). They never store, send, schedule or publish; `openAttemptAnswers` does that with
 * what they return. A transition never changes the journal it is given.
 */
type Operation = NonNullable<QuestionRecord["pending"]>;

/** The answers the player shows: answered questions only, from each question's newest intent. */
export function publishedAnswers(record: BackendAnswerRecord, snapshot: AttemptSnapshot): Record<string, string | string[]> {
  return Object.fromEntries(record.questions.flatMap(q => {
    // The newest intent wins, including a cleared draft over an older selection.
    const value = newest(q);
    if (isUnanswered(value)) return [];
    return [[q.questionId, rulesOf(snapshot, q.questionId).toPlayerAnswer(value)]];
  }));
}

/**
 * A stored journal belongs to this candidate, attempt and paper, and holds only values its questions accept. One
 * that does not is never sent under a guessed association.
 */
export function storedJournalFits(stored: BackendAnswerRecord, snapshot: AttemptSnapshot, candidateId: string): boolean {
  return stored.candidateId === candidateId && stored.attemptId === snapshot.attemptId
    && stored.questions.length === snapshot.questions.length
    && !stored.questions.some(q => {
      const question = snapshot.questions.find(b => b.attemptQuestionId === q.questionId);
      return !question || (q.pending && !isPayloadFor(question, q.pending.answer))
        || [sideValue(q.accepted), ...(q.draft ? [sideValue(q.draft)] : []), ...(q.pending ? [payloadValue(q.pending.answer)] : [])]
          .some(value => !rulesFor(question).acceptable(question, value));
    });
}

/**
 * What an edit does to the journal. `ignored`: the value is refused, or changes nothing. `dropped`: a clear of an
 * answer the exam service never received, so nothing is sent. `drafted`: a new draft, with an operation for it unless
 * one is already in flight.
 */
export type EditOutcome = { kind: "ignored" } | { kind: "dropped" | "drafted"; next: BackendAnswerRecord };
export function applyEdit(record: BackendAnswerRecord, snapshot: AttemptSnapshot, questionId: string, answer: AnswerValue): EditOutcome {
  const question = snapshot.questions.find(q => q.attemptQuestionId === questionId);
  const value = isSelection(answer) ? canonical(answer) : answer;
  if (!question || !rulesFor(question).acceptable(question, value)) return { kind: "ignored" };
  const next = structuredClone(record);
  const current = next.questions.find(q => q.questionId === questionId)!;
  // An unchanged program or text is not sent again.
  if (!isSelection(value) && sameValue(newest(current), value)) return { kind: "ignored" };
  if (isUnanswered(value)) {
    // Already empty, or about to be: nothing more to send.
    if (isUnanswered(newest(current))) return { kind: "ignored" };
    // An answer the exam service never received is dropped rather than sent and then cleared.
    if (!current.pending && isUnanswered(sideValue(current.accepted))) {
      current.draft = null;
      return { kind: "dropped", next };
    }
  }
  next.editSequence++;
  current.draft = { editId: next.editSequence, ...sideFields(value) };
  if (!current.pending) current.pending = createAnswerOperation(current.draft, current.accepted.revision, rulesFor(question));
  return { kind: "drafted", next };
}

/**
 * The value that clears a question (`sourceCode` undefined), or a Coding question's program in the runtime it last
 * used. `null` when the question is not on the paper or does not take a program.
 */
export function clearedOrCode(record: BackendAnswerRecord, snapshot: AttemptSnapshot, questionId: string,
  sourceCode: string | undefined): AnswerValue | null {
  const question = snapshot.questions.find(q => q.attemptQuestionId === questionId);
  if (!question) return null;
  const rules = rulesFor(question);
  const current = record.questions.find(q => q.questionId === questionId);
  const emptied = rules.cleared(question, current ? newest(current) : []);
  if (sourceCode === undefined) return emptied;
  return rules.takesCode && isCode(emptied) ? { ...emptied, sourceCode } : null;
}

/** Gives the first draft with no operation in flight its operation, against the accepted revision. `null`: none. */
export function queueUnsentDraft(record: BackendAnswerRecord, snapshot: AttemptSnapshot): BackendAnswerRecord | null {
  const unsent = record.questions.find(q => q.draft && !q.pending);
  if (!unsent?.draft) return null;
  const next = structuredClone(record);
  const current = next.questions.find(q => q.questionId === unsent.questionId)!;
  current.pending = createAnswerOperation(unsent.draft, current.accepted.revision, rulesOf(snapshot, current.questionId));
  return next;
}

/**
 * Records the exam service's acceptance of an operation: it becomes the accepted baseline, and the draft it was made
 * from is settled. `null` when the journal no longer holds that operation at that revision, which needs recovery.
 */
export function acknowledgeOperation(record: BackendAnswerRecord, questionId: string, operation: Operation,
  acceptedRevision: number): BackendAnswerRecord | null {
  const next = structuredClone(record);
  const current = next.questions.find(q => q.questionId === questionId)!;
  if (current.pending?.operationId !== operation.operationId || current.pending.revision !== acceptedRevision) return null;
  current.accepted = { revision: acceptedRevision, ...sideFields(payloadValue(operation.answer)), lastOperationId: operation.operationId };
  current.pending = null;
  if (current.draft?.editId === operation.editId) current.draft = null;
  return next;
}

/**
 * The journal that submission sends, with an operation for every unsent draft, and the final answers it carries.
 * Refused with {@link AnswerRecoveryRequired} when a newer edit waits behind an operation still in flight: its
 * baseline is unknown until that one is recovered.
 */
export function prepareFinal(record: BackendAnswerRecord, snapshot: AttemptSnapshot) {
  const next = structuredClone(record);
  for (const q of next.questions) {
    // A successor must wait for recovery of its predecessor, never guess its baseline.
    if (q.pending && q.draft?.editId !== q.pending.editId) throw new AnswerRecoveryRequired();
    if (!q.pending && q.draft) q.pending = createAnswerOperation(q.draft, q.accepted.revision, rulesOf(snapshot, q.questionId));
  }
  const operations = next.questions.flatMap(q => {
    if (!q.pending) return [];
    const { editId: _editId, ...operation } = q.pending;
    return [{ ...operation, attemptQuestionId: q.questionId }];
  });
  return { next, operations };
}

/** The student keeps their own answers over a conflict: each rejected operation becomes a draft to send again. */
export function confirmConflicts(record: BackendAnswerRecord, conflicts: ReadonlySet<string>): BackendAnswerRecord {
  const next = structuredClone(record);
  for (const q of next.questions) {
    // Explicit confirmation replaces a rejected operation, never an uncertain replay.
    if (q.pending && conflicts.has(q.questionId)) {
      q.draft ??= { editId: q.pending.editId, ...sideFields(payloadValue(q.pending.answer)) };
      q.pending = null;
    }
  }
  return next;
}
