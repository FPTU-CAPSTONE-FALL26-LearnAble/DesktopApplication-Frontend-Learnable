import type { AttemptSnapshot } from "@shared/domain/attempt";
import { getAnswerOperationStatus, getAttempt, saveAttemptAnswer } from "@/api/attempt";
import { ApiFailure } from "@/api/client";
import { serverClock } from "@/lib/time/serverClock";
import { AnswerRecoveryRequired, createBackendAnswerStorage, type BackendAnswerRecord, type BackendAnswerStorage } from "../persistence/backendAnswerStorage";
import { sameAttemptIdentity } from "./attemptIdentity";

export interface AttemptAnswersState {
  /** `offline`: the exam service cannot be reached. Answering continues; retained answers are sent once it returns. */
  status: "saved" | "saving" | "offline" | "storage-error" | "recovery-required" | "hydrating" | "reconciling" | "conflict" | "auth-required" | "finalized";
  finalized?: boolean;
  /** Answered questions only: a single-choice question maps to its option, a multiple-response question to its selection. */
  answers: Record<string, string | string[]>;
}
type QuestionRecord = BackendAnswerRecord["questions"][number];
type SelectionKind = "Single" | "Multiple";
/** The exam service's canonical (ordinal) order, so a selection compares and replays identically. */
const canonical = (optionIds: readonly string[]) => [...new Set(optionIds)].sort();
const same = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((option, index) => option === b[index]);
/** The newest intent for a question: a draft, else the operation in flight, else what the exam service accepted. */
const newest = (q: QuestionRecord) => q.draft ? q.draft.selectedOptionIds : q.pending ? q.pending.answer.selectedOptionIds : q.accepted.selectedOptionIds;
function createAnswerOperation(edit: NonNullable<QuestionRecord["draft"]>, baseRevision: number, kind: SelectionKind): NonNullable<QuestionRecord["pending"]> {
  return { editId: edit.editId, operationId: crypto.randomUUID(), baseRevision, revision: baseRevision + 1,
    answer: { kind, selectedOptionIds: edit.selectedOptionIds } };
}
const selectionKind = (snapshot: AttemptSnapshot, questionId: string) =>
  snapshot.questions.find(q => q.attemptQuestionId === questionId)?.questionType as SelectionKind;
const acceptedBaseline = (saved: AttemptSnapshot["answers"][number] | undefined): QuestionRecord["accepted"] =>
  ({ revision: saved?.revision ?? 0, selectedOptionIds: canonical(saved?.answer.selectedOptionIds ?? []), lastOperationId: saved?.lastOperationId ?? null });

function mergeRecoveredAnswers(record: BackendAnswerRecord, fresh: AttemptSnapshot,
  operations: Map<string, Awaited<ReturnType<typeof getAnswerOperationStatus>>>) {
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
        && same(baseline.selectedOptionIds, op.answer.selectedOptionIds);
      if (result?.found && (result.acceptedRevision !== op.revision || baseline.revision < op.revision)) throw new AnswerRecoveryRequired();
      if (matches || (result?.found && baseline.revision > op.revision && q.draft?.editId === op.editId)) {
        q.pending = null;
        if (q.draft?.editId === op.editId) q.draft = null;
      } else if (result?.found || baseline.revision !== op.baseRevision || baseline.lastOperationId !== q.accepted.lastOperationId
        || !same(baseline.selectedOptionIds, q.accepted.selectedOptionIds)) conflicts.add(q.questionId);
      // Negative lookup + unchanged authoritative baseline permits only identical replay.
    } else if (q.draft && baseline.revision !== q.accepted.revision) {
      q.pending = createAnswerOperation(q.draft, q.accepted.revision, selectionKind(fresh, q.questionId));
      conflicts.add(q.questionId);
    }
    q.accepted = baseline;
  }
  return { next, conflicts };
}
/**
 * Backoff for automatic retries. A failure that is not an outage gets the first three; an outage (or a request the
 * exam service never acted on) keeps the last delay until the service is reachable again.
 */
const RETRY_DELAYS_MS = [500, 1500, 4000, 10_000];
const BOUNDED_RETRIES = 3;
/** No answer from the exam service at all, or a server fault: an outage, which may last longer than any retry budget. */
/** A selection this question can hold: its own options, and at most one for single choice. Essay is never answerable. */
const acceptable = (question: AttemptSnapshot["questions"][number], selected: readonly string[]) =>
  (question.questionType === "Multiple" || (question.questionType === "Single" && selected.length <= 1))
  && selected.every(option => question.options.some(o => o.optionId === option));
const isOutage = (error: unknown) => error instanceof ApiFailure
  && (error.detail.kind === "network" || (error.detail.kind === "server" && (error.detail.status ?? 0) >= 500));
export async function openAttemptAnswers(snapshot: AttemptSnapshot, candidateId: string,
  storage: BackendAnswerStorage = createBackendAnswerStorage(candidateId, snapshot.attemptId), answeringAllowed = true,
  signal?: AbortSignal) {
  let record: BackendAnswerRecord = {
    version: 2, candidateId, attemptId: snapshot.attemptId, editSequence: 0,
    questions: snapshot.questions.map(q => ({ questionId: q.attemptQuestionId,
      accepted: acceptedBaseline(snapshot.answers.find(a => a.attemptQuestionId === q.attemptQuestionId)), draft: null, pending: null })),
  };
  let status: AttemptAnswersState["status"] = "saved";
  const listeners = new Set<() => void>();
  let retry: (() => void) | null = null;
  let deferredAcknowledgment: (() => void) | null = null;
  let active = !signal?.aborted;
  let sending = false;
  let uncertain = false;
  let reconciling = false;
  let recoveryAllowed = false;
  let retryCount = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let deadlineAt = snapshot.deadlineAt;
  /** The exam service is out of reach. Answering continues into the journal, and nothing here gives up retrying. */
  let outage = false;
  /** Resends of an operation the exam service did not act on; unbounded, because the outage may outlast the retry budget. */
  let resendCount = 0;
  let resendTimer: ReturnType<typeof setTimeout> | undefined;
  /** The status while work is in hand: an outage stays announced as one, so a retry never flips what is spoken. */
  const busy = () => { status = outage ? "offline" : "saving"; };
  let terminal = snapshot.status !== "Active";
  let conflicts = new Set<string>();
  let editingAllowed = answeringAllowed;
  let submissionLocked = false;
  let recoveringForSubmission = false;
  let hydrated = false;
  let state: AttemptAnswersState;
  const publish = () => {
    state = { status, ...(terminal ? { finalized: true } : {}), answers: Object.fromEntries(record.questions.flatMap(q => {
      // The newest intent wins, including a cleared draft over an older selection.
      const selected = newest(q);
      if (!selected.length) return [];
      return [[q.questionId, selectionKind(snapshot, q.questionId) === "Multiple" ? selected : selected[0]]];
    })) };
    for (const listener of listeners) listener();
  };
  const close = () => {
    active = false;
    if (timer) clearTimeout(timer);
    if (resendTimer) clearTimeout(resendTimer);
    listeners.clear();
    signal?.removeEventListener("abort", close);
  };
  signal?.addEventListener("abort", close, { once: true });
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
  const scheduleRecovery = (unbounded = false) => {
    if (!active || submissionLocked || timer || (!unbounded && retryCount >= BOUNDED_RETRIES) || status === "auth-required" || status === "conflict" || terminal) return;
    timer = setTimeout(() => { timer = undefined; void reconcile(); }, RETRY_DELAYS_MS[Math.min(retryCount++, RETRY_DELAYS_MS.length - 1)]);
  };
  /** Sends the same pending operation again later. While answering is suspended, resuming sends it instead. */
  const scheduleResend = () => {
    if (!active || resendTimer) return;
    resendTimer = setTimeout(() => { resendTimer = undefined; pump(); }, RETRY_DELAYS_MS[Math.min(resendCount++, RETRY_DELAYS_MS.length - 1)]);
  };
  /**
   * A save or check that may or may not have landed. Nothing more is sent until a read-only check settles it. In an
   * outage the student keeps answering and the check repeats until the service returns; otherwise it is bounded and
   * answering waits for recovery.
   */
  const recoveryFailure = (error: unknown) => {
    uncertain = true;
    outage = isOutage(error);
    if (status !== "storage-error") {
      status = error instanceof ApiFailure && error.detail.kind === "unauthorized" ? "auth-required"
        // Before the first check against the server there is nothing safe to edit, so it stays checking.
        : outage ? (hydrated ? "offline" : "hydrating") : "recovery-required";
    }
    publish();
    if (outage) scheduleRecovery(true);
    else if (!(error instanceof ApiFailure) || error.detail.kind === "parse") scheduleRecovery();
  };
  const reconcile = async () => {
    if (!active || sending || reconciling || status === "storage-error" || !recoveryAllowed || terminal) return;
    reconciling = true;
    status = !hydrated ? "hydrating" : outage ? "offline" : "reconciling"; publish();
    try {
      const operations = new Map<string, Awaited<ReturnType<typeof getAnswerOperationStatus>>>();
      let lookupError: unknown;
      for (const q of record.questions) if (q.pending) {
        try { operations.set(q.pending.operationId, await getAnswerOperationStatus(snapshot.attemptId, q.pending.operationId)); }
        catch (error) { lookupError = error; break; }
      }
      const fresh = await getAttempt(snapshot.attemptId);
      if (!active) return;
      if (!sameAttemptIdentity(snapshot, fresh)) throw new AnswerRecoveryRequired();
      if (Date.parse(fresh.deadlineAt) > Date.parse(deadlineAt)) deadlineAt = fresh.deadlineAt;
      if (fresh.status !== "Active") {
        terminal = true;
        const finalize = () => { status = "finalized"; publish(); };
        if (status as AttemptAnswersState["status"] === "storage-error") deferredAcknowledgment = finalize;
        else finalize();
        return;
      }
      // A failed lookup never establishes that the write was absent.
      if (lookupError) throw lookupError;
      const applySnapshot = () => {
        try {
          const merged = mergeRecoveredAnswers(record, fresh, operations);
          commit(merged.next, () => {
            hydrated = true;
            uncertain = false;
            outage = false;
            conflicts = merged.conflicts;
            status = conflicts.size ? "conflict" : "saving";
            publish();
            if (!conflicts.size) pump();
          });
        } catch (error) { recoveryFailure(error); }
      };
      if (status as AttemptAnswersState["status"] === "storage-error") deferredAcknowledgment = applySnapshot;
      else applySnapshot();
    } catch (error) { if (active) recoveryFailure(error); }
    finally { reconciling = false; publish(); pump(); }
  };
  const pump = () => {
    if (!active || sending || reconciling || terminal || status === "storage-error" || status === "recovery-required"
      || status === "conflict" || status === "auth-required") return;
    // In an outage the scheduled check settles it; anything else needs recovery before another send.
    if (uncertain) { if (!outage) { status = "recovery-required"; publish(); } return; }
    if ((submissionLocked && !recoveringForSubmission) || (!editingAllowed && !recoveringForSubmission)
      || serverClock.now() >= Date.parse(deadlineAt)) return;
    const unsent = record.questions.find(q => q.draft && !q.pending);
    if (unsent?.draft) {
      const next = structuredClone(record);
      const current = next.questions.find(q => q.questionId === unsent.questionId)!;
      current.pending = createAnswerOperation(unsent.draft, current.accepted.revision, selectionKind(snapshot, current.questionId));
      commit(next, () => { busy(); publish(); pump(); });
      return;
    }
    const question = record.questions.find(q => q.pending);
    if (!question?.pending) { recoveringForSubmission = false; status = "saved"; publish(); return; }
    const operation = question.pending;
    sending = true;
    busy();
    publish();
    const { editId: _editId, ...payload } = operation;
    void saveAttemptAnswer(snapshot.attemptId, question.questionId, payload).then(ack => {
      if (!active) return;
      if (Date.parse(ack.deadlineAt) < Date.parse(deadlineAt) || ack.status === "Cancelled") throw new AnswerRecoveryRequired();
      if (Date.parse(ack.deadlineAt) > Date.parse(deadlineAt)) deadlineAt = ack.deadlineAt;
      if (ack.status === "Submitted") terminal = true;
      const acknowledge = () => {
        sending = false;
        const next = structuredClone(record);
        const current = next.questions.find(q => q.questionId === question.questionId)!;
        if (current.pending?.operationId !== operation.operationId || current.pending.revision !== ack.acceptedRevision) {
          status = "recovery-required"; publish(); return;
        }
        current.accepted = { revision: ack.acceptedRevision, selectedOptionIds: operation.answer.selectedOptionIds, lastOperationId: operation.operationId };
        current.pending = null;
        retryCount = 0;
        resendCount = 0;
        outage = false;
        if (current.draft?.editId === operation.editId) current.draft = null;
        commit(next, () => { status = terminal ? "finalized" : "saving"; publish(); pump(); });
      };
      if (status === "storage-error") deferredAcknowledgment = acknowledge;
      else acknowledge();
    }).catch(error => {
      if (!active) return;
      sending = false;
      if (error instanceof ApiFailure && (error.detail.code === "DEADLINE_REACHED" || error.detail.code === "ATTEMPT_FINALIZED")) {
        terminal = true;
        if (timer) clearTimeout(timer);
        if (status !== "storage-error") status = "finalized";
        publish();
        return;
      }
      if (error instanceof ApiFailure && error.detail.kind === "network" && error.detail.unsent) {
        // The exam service did not act on it (its sign-in could not be renewed while out of reach): nothing is
        // uncertain, so the operation stays pending as it is, answering continues, and the same request goes again.
        outage = true;
        busy();
        publish();
        scheduleResend();
        return;
      }
      recoveryAllowed = true;
      recoveryFailure(error);
      if (error instanceof ApiFailure && error.detail.code === "ANSWER_REVISION_CONFLICT") scheduleRecovery();
    });
  };
  const initialize = async () => {
    try {
      await storage.checkLegacy();
      if (!active) { publish(); return; }
      const stored = storage.read();
      if (stored) {
        const baseline = record;
        if (stored.candidateId !== candidateId || stored.attemptId !== snapshot.attemptId
          || stored.questions.length !== baseline.questions.length
          || stored.questions.some(q => {
            const question = snapshot.questions.find(b => b.attemptQuestionId === q.questionId);
            return !question || (q.pending && q.pending.answer.kind !== question.questionType)
              || [q.accepted.selectedOptionIds, q.draft?.selectedOptionIds ?? [], q.pending?.answer.selectedOptionIds ?? []].some(selected =>
                !acceptable(question, selected));
          })) throw new AnswerRecoveryRequired();
        record = stored;
        recoveryAllowed = true;
        if (stored.questions.some(q => q.pending)) {
          if (terminal) { status = "finalized"; publish(); return; }
          uncertain = true;
          await reconcile();
          return;
        }
        const merged = mergeRecoveredAnswers(stored, snapshot, new Map());
        record = merged.next;
        conflicts = merged.conflicts;
      }
      storage.write(record);
      hydrated = true;
      status = terminal ? "finalized" : conflicts.size ? "conflict" : record.questions.some(q => q.draft) ? "saving" : "saved";
      retry = null;
    } catch (error) {
      status = error instanceof AnswerRecoveryRequired || (error instanceof Error && error.name === "LegacyAnswersNeedOwnership") ? "recovery-required" : "storage-error";
      retry = status === "storage-error" ? () => { void initialize(); } : null;
    }
    publish();
  };
  const edit = (questionId: string, optionIds: readonly string[]) => {
    if (!active || submissionLocked || !hydrated || terminal || !editingAllowed || status === "storage-error" || status === "recovery-required" || status === "conflict" || status === "auth-required" || snapshot.status !== "Active"
      || serverClock.now() >= Date.parse(deadlineAt)) return;
    const question = snapshot.questions.find(q => q.attemptQuestionId === questionId);
    const selectedOptionIds = canonical(optionIds);
    if (!question || !acceptable(question, selectedOptionIds)) return;
    const next = structuredClone(record);
    const current = next.questions.find(q => q.questionId === questionId)!;
    if (!selectedOptionIds.length) {
      // Already empty, or about to be: nothing more to send.
      if (!newest(current).length) return;
      // A selection the exam service never received is dropped rather than sent and then cleared.
      if (!current.pending && !current.accepted.selectedOptionIds.length) {
        current.draft = null;
        commit(next, () => { publish(); pump(); });
        return;
      }
    }
    next.editSequence++;
    current.draft = { editId: next.editSequence, selectedOptionIds };
    if (!current.pending) current.pending = createAnswerOperation(current.draft, current.accepted.revision, question.questionType as SelectionKind);
    commit(next, () => { if (!reconciling) busy(); publish(); pump(); });
  };
  await initialize();
  return {
    getState: () => state,
    getDeadlineAt: () => deadlineAt,
    extendDeadline(nextDeadlineAt: string) {
      if (!active || terminal || Date.parse(nextDeadlineAt) <= Date.parse(deadlineAt)) return;
      deadlineAt = nextDeadlineAt;
      publish();
      pump();
    },
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    setEditingAllowed(allowed: boolean) { editingAllowed = allowed; if (allowed) pump(); },
    lockForSubmission() { submissionLocked = true; if (timer) clearTimeout(timer); if (resendTimer) clearTimeout(resendTimer); },
    async prepareFinalAnswers() {
      submissionLocked = true;
      recoveringForSubmission = false;
      if (status === "storage-error") throw new AnswerRecoveryRequired();
      if (sending || reconciling) await new Promise<void>((resolve, reject) => {
        const listener = () => {
          if (status === "storage-error") { listeners.delete(listener); reject(new AnswerRecoveryRequired()); }
          else if (!sending && !reconciling) { listeners.delete(listener); resolve(); }
        };
        listeners.add(listener);
      });
      if (!active || (status as AttemptAnswersState["status"]) === "storage-error" || status === "conflict" || status === "auth-required"
        || (!hydrated && !terminal)) throw new AnswerRecoveryRequired();
      const next = structuredClone(record);
      for (const q of next.questions) {
        // A successor must wait for recovery of its predecessor, never guess its baseline.
        if (q.pending && q.draft?.editId !== q.pending.editId) throw new AnswerRecoveryRequired();
        if (!q.pending && q.draft) q.pending = createAnswerOperation(q.draft, q.accepted.revision, selectionKind(snapshot, q.questionId));
      }
      storage.write(next);
      record = next;
      return next.questions.flatMap(q => {
        if (!q.pending) return [];
        const { editId: _editId, ...operation } = q.pending;
        return [{ ...operation, attemptQuestionId: q.questionId }];
      });
    },
    /** Chooses the one option of a single-choice question. */
    select(questionId: string, optionId: string) { edit(questionId, [optionId]); },
    /** Replaces the whole selection of a question: for multiple response, any distinct subset of its options. */
    setSelection(questionId: string, optionIds: readonly string[]) { edit(questionId, optionIds); },
    /** Leaves the question unanswered. A selection the exam service never received is simply dropped, with no request. */
    clear(questionId: string) { edit(questionId, []); },
    retryStorage() { retry?.(); },
    recover() {
      if (timer) clearTimeout(timer);
      timer = undefined; retryCount = 0;
      // Explicit recovery may drain revisioned saves while all new editing stays locked.
      recoveringForSubmission = submissionLocked;
      void reconcile();
    },
    confirmConflict() {
      if (!active || status !== "conflict" || terminal) return;
      const next = structuredClone(record);
      for (const q of next.questions) {
        // Explicit confirmation replaces a rejected operation, never an uncertain replay.
        if (q.pending && conflicts.has(q.questionId)) {
          q.draft ??= { editId: q.pending.editId, selectedOptionIds: q.pending.answer.selectedOptionIds };
          q.pending = null;
        }
      }
      commit(next, () => { uncertain = false; status = "saving"; publish(); pump(); });
    },
    close,
  };
}
export type AttemptAnswers = Awaited<ReturnType<typeof openAttemptAnswers>>;
