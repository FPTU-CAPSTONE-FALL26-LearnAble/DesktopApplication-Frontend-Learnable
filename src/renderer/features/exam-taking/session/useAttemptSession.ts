import { useEffect, useState, useSyncExternalStore } from "react";
import type { AttemptSnapshot } from "@shared/domain/attempt";
import { openAttemptAnswers, type AttemptAnswers, type AttemptAnswersState } from "../answers/openAttemptAnswers";
import { openBackendSubmission, type BackendSubmission, type BackendSubmissionState } from "../submission/openBackendSubmission";
import { effectiveDeadline } from "./attemptSnapshot";

const loadingAnswers: AttemptAnswersState = { status: "saving", answers: {} };
const loadingSubmission: BackendSubmissionState = { phase: "preparing", result: null, receipt: null, outcomes: [], error: null };
const noSubscribe = () => () => {};

/**
 * Opens the attempt's answer store and submission, and closes them on unmount. Until they open, it reports a loading
 * state. The deadline is the later of the attempt's and the lockdown's; a later lockdown deadline is passed on to the
 * answer store.
 */
export function useAttemptSession({ snapshot, candidateId, authoritativeDeadline }: {
  snapshot: AttemptSnapshot;
  candidateId: string;
  authoritativeDeadline?: number;
}) {
  const [attempt, setAttempt] = useState<AttemptAnswers | null>(null);
  const [submission, setSubmission] = useState<BackendSubmission | null>(null);
  const [openFailed, setOpenFailed] = useState(false);
  const [opening, setOpening] = useState(0);

  useEffect(() => {
    let answers: AttemptAnswers | undefined;
    let currentSubmission: BackendSubmission | undefined;
    let disposed = false;
    const abort = new AbortController();
    setAttempt(null);
    setSubmission(null);
    setOpenFailed(false);
    void openAttemptAnswers(snapshot, candidateId, undefined, false, abort.signal).then(value => {
      answers = value;
      if (disposed) { value.close(); return; }
      currentSubmission = openBackendSubmission(snapshot, candidateId, value);
      setSubmission(currentSubmission);
      setAttempt(value);
      if (currentSubmission.getState().phase === "recovery-required") void currentSubmission.retry();
    }).catch(() => { if (!disposed) setOpenFailed(true); });
    return () => { disposed = true; abort.abort(); currentSubmission?.close(); answers?.close(); };
  }, [snapshot, candidateId, opening]);

  const answers = useSyncExternalStore(attempt?.subscribe ?? noSubscribe, attempt?.getState ?? (() => loadingAnswers));
  const submissionState = useSyncExternalStore(submission?.subscribe ?? noSubscribe, submission?.getState ?? (() => loadingSubmission));
  const attemptDeadlineAt = useSyncExternalStore(attempt?.subscribe ?? noSubscribe, () => attempt?.getDeadlineAt() ?? snapshot.deadlineAt);
  const deadlineAt = effectiveDeadline(attemptDeadlineAt, authoritativeDeadline);

  useEffect(() => {
    if (deadlineAt !== attemptDeadlineAt) attempt?.extendDeadline(deadlineAt);
  }, [attempt, deadlineAt, attemptDeadlineAt]);

  return {
    attempt,
    submission,
    answers,
    submissionState,
    deadlineAt,
    openFailed,
    /** Retries storage: on the open store, or by opening it again when opening failed. */
    retryStorage: () => { if (attempt) attempt.retryStorage(); else setOpening(value => value + 1); },
  };
}
