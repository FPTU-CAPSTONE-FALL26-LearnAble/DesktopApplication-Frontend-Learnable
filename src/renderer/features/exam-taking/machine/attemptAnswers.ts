import type { AttemptSnapshot } from "@shared/domain/attempt";
import { saveAttemptAnswer } from "@/api/attempt";
import { serverClock } from "@/lib/time/serverClock";
import { AnswerRecoveryRequired, createBackendAnswerStorage, type BackendAnswerRecord, type BackendAnswerStorage } from "../persistence/backendAnswerStorage";

export interface AttemptAnswersState {
  status: "saved" | "saving" | "storage-error" | "recovery-required";
  answers: Record<string, string>;
}
type QuestionRecord = BackendAnswerRecord["questions"][number];
function createAnswerOperation(edit: NonNullable<QuestionRecord["draft"]>, baseRevision: number): NonNullable<QuestionRecord["pending"]> {
  return { editId: edit.editId, operationId: crypto.randomUUID(), baseRevision, revision: baseRevision + 1,
    answer: { kind: "Single", selectedOptionIds: [edit.optionId] } };
}
export async function openAttemptAnswers(snapshot: AttemptSnapshot, candidateId: string,
  storage: BackendAnswerStorage = createBackendAnswerStorage(candidateId, snapshot.attemptId)) {
  let record: BackendAnswerRecord = {
    version: 1, candidateId, attemptId: snapshot.attemptId, editSequence: 0,
    questions: snapshot.questions.map(q => {
      const saved = snapshot.answers.find(a => a.attemptQuestionId === q.attemptQuestionId);
      return { questionId: q.attemptQuestionId, accepted: { revision: saved?.revision ?? 0,
        optionId: saved?.answer.selectedOptionIds?.[0] ?? null, lastOperationId: saved?.lastOperationId ?? null }, draft: null, pending: null };
    }),
  };
  let status: AttemptAnswersState["status"] = "saved";
  const listeners = new Set<() => void>();
  let retry: (() => void) | null = null;
  let deferredAcknowledgment: (() => void) | null = null;
  let active = true;
  let sending = false;
  let uncertain = false;
  let editingAllowed = true;
  let state: AttemptAnswersState;
  const publish = () => {
    state = { status, answers: Object.fromEntries(record.questions.flatMap(q => {
      const option = q.draft?.optionId ?? q.pending?.answer.selectedOptionIds[0] ?? q.accepted.optionId;
      return option ? [[q.questionId, option]] : [];
    })) };
    for (const listener of listeners) listener();
  };
  const commit = (next: BackendAnswerRecord, after: () => void) => {
    try { storage.write(next); }
    catch {
      status = "storage-error";
      retry = () => commit(next, after);
      publish();
      return;
    }
    record = next;
    retry = null;
    if (deferredAcknowledgment) {
      const acknowledge = deferredAcknowledgment;
      deferredAcknowledgment = null;
      acknowledge();
    } else after();
  };
  const pump = () => {
    if (!active || sending || status === "storage-error" || status === "recovery-required") return;
    if (uncertain) { status = "recovery-required"; publish(); return; }
    if (!editingAllowed || serverClock.now() >= Date.parse(snapshot.deadlineAt)) return;
    const unsent = record.questions.find(q => q.draft && !q.pending);
    if (unsent?.draft) {
      const next = structuredClone(record);
      const current = next.questions.find(q => q.questionId === unsent.questionId)!;
      current.pending = createAnswerOperation(unsent.draft, current.accepted.revision);
      commit(next, () => { status = "saving"; publish(); pump(); });
      return;
    }
    const question = record.questions.find(q => q.pending);
    if (!question?.pending) { status = "saved"; publish(); return; }
    const operation = question.pending;
    sending = true;
    status = "saving";
    publish();
    const { editId: _editId, ...payload } = operation;
    void saveAttemptAnswer(snapshot.attemptId, question.questionId, payload).then(ack => {
      if (Date.parse(ack.deadlineAt) !== Date.parse(snapshot.deadlineAt) || ack.status !== "Active") throw new AnswerRecoveryRequired();
      const acknowledge = () => {
        sending = false;
        const next = structuredClone(record);
        const current = next.questions.find(q => q.questionId === question.questionId)!;
        if (current.pending?.operationId !== operation.operationId || current.pending.revision !== ack.acceptedRevision) {
          status = "recovery-required"; publish(); return;
        }
        current.accepted = { revision: ack.acceptedRevision, optionId: operation.answer.selectedOptionIds[0], lastOperationId: operation.operationId };
        current.pending = null;
        if (current.draft?.editId === operation.editId) current.draft = null;
        commit(next, () => { status = "saving"; publish(); pump(); });
      };
      if (status === "storage-error") deferredAcknowledgment = acknowledge;
      else acknowledge();
    }).catch(() => {
      sending = false;
      uncertain = true;
      if (status !== "storage-error") status = "recovery-required";
      publish();
    });
  };
  const initialize = async () => {
    try {
      await storage.checkLegacy();
      const stored = storage.read();
      if (stored) {
        const baseline = record;
        record = stored;
        if (stored.questions.some(q => q.pending || q.draft) || JSON.stringify(stored.questions) !== JSON.stringify(baseline.questions)) throw new AnswerRecoveryRequired();
      }
      storage.write(record);
      status = "saved";
      retry = null;
    } catch (error) {
      status = error instanceof AnswerRecoveryRequired || (error instanceof Error && error.name === "LegacyAnswersNeedOwnership") ? "recovery-required" : "storage-error";
      retry = status === "storage-error" ? () => { void initialize(); } : null;
    }
    publish();
  };
  await initialize();
  return {
    getState: () => state,
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    setEditingAllowed(allowed: boolean) { editingAllowed = allowed; if (allowed) pump(); },
    select(questionId: string, optionId: string) {
      if (!active || !editingAllowed || status === "storage-error" || status === "recovery-required" || snapshot.status !== "Active"
        || serverClock.now() >= Date.parse(snapshot.deadlineAt)) return;
      const question = snapshot.questions.find(q => q.attemptQuestionId === questionId);
      if (question?.questionType !== "Single" || !question.options.some(o => o.optionId === optionId)) return;
      const next = structuredClone(record);
      const current = next.questions.find(q => q.questionId === questionId)!;
      next.editSequence++;
      current.draft = { editId: next.editSequence, optionId };
      if (!current.pending) current.pending = createAnswerOperation(current.draft, current.accepted.revision);
      commit(next, () => { status = "saving"; publish(); pump(); });
    },
    retryStorage() { retry?.(); },
    close() { active = false; listeners.clear(); },
  };
}
export type AttemptAnswers = Awaited<ReturnType<typeof openAttemptAnswers>>;
