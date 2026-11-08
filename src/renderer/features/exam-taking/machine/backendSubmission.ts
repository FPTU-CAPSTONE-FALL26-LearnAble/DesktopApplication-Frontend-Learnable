import type { AttemptReceipt, AttemptSnapshot, SubmissionResult } from "@shared/domain/attempt";
import { ApiFailure } from "@/api/client";
import { getAttempt, getSubmissionOperationStatus, submitAttempt } from "@/api/attempt";
import { createBackendSubmissionStorage, validateSubmissionJournal, type BackendSubmissionStorage, type SubmissionJournal } from "../persistence/backendSubmissionStorage";
import type { AttemptAnswers } from "./attemptAnswers";
import { sameAttemptIdentity } from "./attemptIdentity";

export interface BackendSubmissionState {
  phase: "editing" | "preparing" | "submitting" | "reconciling" | "recovery-required" | "storage-error" | "submitted";
  receipt: AttemptReceipt | null;
  result: SubmissionResult | null;
  outcomes: (SubmissionResult["finalAnswerResults"][number] & { questionId: string })[];
  error: string | null;
}

/** Ordinary receipts establish attempt outcome only. No native restriction release is requested. */
export function openBackendSubmission(snapshot: AttemptSnapshot, candidateId: string, answers: AttemptAnswers,
  storage: BackendSubmissionStorage = createBackendSubmissionStorage(candidateId, snapshot)) {
  let state: BackendSubmissionState = { phase: "editing", receipt: null, result: null, outcomes: [], error: null };
  let journal: SubmissionJournal | null = null;
  let loaded = false, active = true, requested = false;
  let acknowledged: SubmissionResult | null = null;
  let busy: Promise<void> | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let retries = 0;
  const listeners = new Set<() => void>();
  const publish = (phase: BackendSubmissionState["phase"], error: string | null = null) => {
    if (!active) return;
    state = { phase, error, result: phase === "submitted" ? acknowledged : null,
      outcomes: phase === "submitted" ? (acknowledged?.finalAnswerResults ?? []).map(result => ({ ...result,
        questionId: journal!.request.finalAnswers.find(a => a.operationId === result.operationId)!.attemptQuestionId })) : [],
      receipt: phase === "submitted" ? acknowledged?.receipt ?? snapshot.receipt : null };
    for (const listener of listeners) listener();
  };
  const load = () => {
    try {
      journal = storage.read();
      if (journal) validateSubmissionJournal(journal, candidateId, snapshot);
      loaded = true;
      if (journal || snapshot.status !== "Active") answers.lockForSubmission();
      if (journal?.result) { acknowledged = journal.result; publish("submitted"); }
      else if (journal) publish("recovery-required", "Submission is pending. Recover the same request and receipt.");
      else if (snapshot.status === "Submitted") publish("submitted");
      else publish("editing");
    } catch { publish("storage-error", "Unable to recover submission storage. Saved work is retained. Retry storage recovery."); }
  };
  const complete = (result: SubmissionResult) => {
    // Validate the entire manifest against the frozen paper before retaining acceptance.
    const next = validateSubmissionJournal({ ...journal!, result }, candidateId, snapshot);
    acknowledged = result;
    try { storage.write(next); journal = next; }
    catch { publish("storage-error", "The server accepted submission, but the receipt could not be saved locally. Retry receipt recovery."); return; }
    if (timer) clearTimeout(timer);
    publish("submitted");
  };
  const run = async () => {
    let reconciledReceipt = snapshot.receipt;
    if (!loaded) { load(); if (!loaded) return; }
    if (state.phase === "submitted") return;
    answers.lockForSubmission();
    if (acknowledged) { complete(acknowledged); return; }
    if (!journal) {
      publish("preparing");
      let next: SubmissionJournal;
      try {
        const finalAnswers = await answers.prepareFinalAnswers();
        if (!active) return;
        next = { version: 1, candidateId, attemptId: snapshot.attemptId, deadlineAt: snapshot.deadlineAt,
          request: { operationId: crypto.randomUUID(), finalAnswers }, result: null };
        validateSubmissionJournal(next, candidateId, snapshot);
      } catch { publish("recovery-required", "Answers need recovery before submission. Pending selections are retained."); return; }
      try { storage.write(next); journal = next; }
      catch { publish("storage-error", "Unable to record submission on this device. No submission was sent. Retry storage."); return; }
    } else {
      publish("reconciling");
      // Even when a submit operation is found, replay retrieves its stored final-answer results.
      // A snapshot receipt alone cannot tell us whether each final answer was applied.
      const operation = await getSubmissionOperationStatus(snapshot.attemptId, journal.request.operationId);
      const fresh = await getAttempt(snapshot.attemptId);
      if (!active) return;
      if (!sameAttemptIdentity(snapshot, fresh) || fresh.status === "Cancelled"
        || (operation.found && fresh.status !== "Submitted")) throw new ApiFailure({ kind: "parse" });
      reconciledReceipt = fresh.receipt;
    }
    if (!active) return;
    publish("submitting");
    const result = await submitAttempt(snapshot.attemptId, snapshot.deadlineAt, journal.request);
    if (reconciledReceipt && JSON.stringify(reconciledReceipt) !== JSON.stringify(result.receipt)) throw new ApiFailure({ kind: "parse" });
    if (active) complete(result);
  };
  const request = () => {
    if (!active) return Promise.resolve();
    if (busy) return busy;
    requested = true;
    answers.lockForSubmission();
    if (timer) clearTimeout(timer);
    const job = run().catch(error => {
      if (!active) return;
      const auth = error instanceof ApiFailure && error.detail.kind === "unauthorized";
      publish("recovery-required", auth ? "Sign in again to recover submission. Saved work is retained."
        : "Submission is unconfirmed. Editing remains closed. Recover the same request and receipt.");
      const transient = error instanceof ApiFailure && (error.detail.kind === "network" || error.detail.kind === "parse"
        || (error.detail.status ?? 0) >= 500);
      if (transient && retries < 3) timer = setTimeout(() => { void request(); }, [500, 1500, 4000][retries++]);
    }).finally(() => { busy = null; });
    busy = job;
    return job;
  };
  load();
  return {
    getState: () => state,
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    get canEdit() { return active && loaded && !requested && !journal && state.phase === "editing" && snapshot.status === "Active"; },
    request,
    retry() {
      retries = 0;
      // Recovering a failed initial read is not consent to start a new submission.
      if (!loaded && !requested) {
        load();
        if (!loaded || !journal || state.phase === "submitted") return Promise.resolve();
      }
      return request();
    },
    close() { active = false; if (timer) clearTimeout(timer); listeners.clear(); },
  };
}
export type BackendSubmission = ReturnType<typeof openBackendSubmission>;
