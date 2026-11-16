import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useParams } from "react-router";
import { getAttempt } from "@/api/attempt";
import type { PlayerAttempt, ExamQuestion } from "@shared/domain/exam";
import { attemptSnapshotSchema } from "@shared/contracts/attempt";
import { Button } from "@/shared/ui/primitives/button";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/shared/ui/primitives/dialog";
import { ExamAssessmentPlayer } from "../components/ExamAssessmentPlayer";
import type { AttemptSnapshot } from "@shared/domain/attempt";
import { openAttemptAnswers, type AttemptAnswers, type AttemptAnswersState } from "../machine/attemptAnswers";
import { useExamTimer } from "../hooks/useExamTimer";
import { openBackendSubmission, type BackendSubmission, type BackendSubmissionState } from "../machine/backendSubmission";

import type { Admission } from "@shared/contracts/lockdown";
import { VerifiedRelease } from "../components/VerifiedRelease";
export function BackendAttemptRoute({ admission, knownAttempt, candidateId, candidateName, authoritativeDeadline, answeringAllowed = true }: {
  admission?: Admission; knownAttempt?: PlayerAttempt; candidateId?: string; candidateName?: string; authoritativeDeadline?: number; answeringAllowed?: boolean;
}) {
  const { attemptId } = useParams<"attemptId">();
  const knownSnapshot = knownAttempt?.attemptId === attemptId ? knownAttempt?.attempt : undefined;
  const knownStale = Boolean(knownSnapshot && authoritativeDeadline !== undefined && Date.parse(knownSnapshot.deadlineAt) < authoritativeDeadline);
  const known = knownStale ? undefined : knownSnapshot;
  const query = useQuery({ queryKey: ["backend-attempt", candidateId, attemptId],
    queryFn: () => getAttempt(attemptId!), enabled: Boolean(candidateId && attemptId && !known), retry: false });
  const source = known ?? query.data;
  const parsed = useMemo(() => attemptSnapshotSchema.safeParse(source), [source]);
  const [validatedAttemptId, setValidatedAttemptId] = useState<string | null>(null);
  const [liveDeadlineAt, setLiveDeadlineAt] = useState<string | null>(null);
  useEffect(() => { setLiveDeadlineAt(null); }, [attemptId]);
  const initialDeadlineValid = validatedAttemptId === attemptId || authoritativeDeadline === undefined
    || (parsed.success && Date.parse(parsed.data.deadlineAt) >= authoritativeDeadline);
  useEffect(() => {
    if (parsed.success && parsed.data.attemptId === attemptId && initialDeadlineValid) {
      setValidatedAttemptId(attemptId);
    }
  }, [parsed, attemptId, initialDeadlineValid]);
  if (!candidateId || !attemptId || query.isError || (known && !parsed.success)
    || (parsed.success && (parsed.data.attemptId !== attemptId || !initialDeadlineValid))) return <main id="main" className="p-6">
    <p role="alert">Unable to load a valid exam attempt. Editing remains blocked. Recover the same attempt; its original deadline remains in effect.</p>
    <Button onClick={() => void query.refetch()}>Try again</Button>
  </main>;
  if (!parsed.success) return <main id="main" className="p-6"><p role="status">Loading exam attempt…</p></main>;
  const snapshot = parsed.data;
  const displayedDeadlineAt = [snapshot.deadlineAt, liveDeadlineAt, authoritativeDeadline !== undefined ? new Date(authoritativeDeadline).toISOString() : null]
    .filter((value): value is string => Boolean(value))
    .reduce((latest, candidate) => Date.parse(candidate) > Date.parse(latest) ? candidate : latest, snapshot.deadlineAt);
  // Single choice and multiple response are answerable; an essay question blocks the whole paper.
  const unsupported = [...new Set(snapshot.questions.filter(q => q.questionType === "Essay").map(q => q.questionType))];
  const message = snapshot.status === "Submitted" ? admission ? "Checking submission. Editing is closed." : "Attempt submitted. Editing is closed."
    : snapshot.status === "Cancelled" ? "Attempt cancelled. Editing is closed."
    : unsupported.length ? `Unsupported paper: ${unsupported.join(", ")}. Editing is blocked. Contact your examiner. Your attempt and original deadline remain in effect.`
    : "Your attempt and original deadline remain in effect.";
  const details = <>
    <p role={unsupported.length && snapshot.status === "Active" ? "alert" : "status"}>{message}</p>
    <dl><dt>Attempt</dt><dd>{snapshot.attemptId}</dd><dt>Deadline</dt><dd><time dateTime={displayedDeadlineAt}>{displayedDeadlineAt}</time></dd>
      {snapshot.receipt && !admission ? <><dt>Receipt</dt><dd>{snapshot.receipt.receiptId}</dd><dt>Submitted at</dt><dd>{snapshot.receipt.submittedAt}</dd></> : null}</dl>
  </>;
  if (unsupported.length || snapshot.status === "Cancelled") return <main id="main" className="space-y-4 p-6">
    {admission && snapshot.receipt ? <VerifiedRelease key={admission.lockdownId} admission={admission}>
      <dl><dt>Receipt</dt><dd>{snapshot.receipt.receiptId}</dd><dt>Submitted at</dt><dd>{snapshot.receipt.submittedAt}</dd></dl>
    </VerifiedRelease> : details}
  </main>;
  return <>
    <section aria-label="Attempt status" className="space-y-4 p-6">{details}</section>
    <ActiveAttempt admission={admission} key={JSON.stringify([candidateId, snapshot.attemptId])} snapshot={snapshot}
      candidateId={candidateId} candidateName={candidateName} title={knownAttempt?.examName ?? "Unknown"} authoritativeDeadline={authoritativeDeadline}
      answeringAllowed={answeringAllowed} onDeadlineChange={setLiveDeadlineAt} />
  </>;
}

const loadingState: AttemptAnswersState = { status: "saving", answers: {} };
const loadingSubmission: BackendSubmissionState = { phase: "preparing", result: null, receipt: null, outcomes: [], error: null };
const noSubscribe = () => () => {};
function ActiveAttempt({ admission, snapshot, candidateId, candidateName, title, authoritativeDeadline, answeringAllowed, onDeadlineChange }: {
  admission?: Admission; snapshot: AttemptSnapshot; candidateId: string; candidateName?: string; title: string; authoritativeDeadline?: number; answeringAllowed: boolean; onDeadlineChange?: (deadlineAt: string) => void;
}) {
  const [attempt, setAttempt] = useState<AttemptAnswers | null>(null);
  const [submission, setSubmission] = useState<BackendSubmission | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [openFailed, setOpenFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let current: AttemptAnswers | undefined;
    let currentSubmission: BackendSubmission | undefined;
    let disposed = false;
    const opening = new AbortController();
    setAttempt(null);
    setSubmission(null);
    setOpenFailed(false);
    void openAttemptAnswers(snapshot, candidateId, undefined, false, opening.signal).then(value => {
      current = value;
      if (disposed) value.close(); else {
        currentSubmission = openBackendSubmission(snapshot, candidateId, value);
        setSubmission(currentSubmission);
        setAttempt(value);
        if (currentSubmission.getState().phase === "recovery-required") void currentSubmission.retry();
      }
    }).catch(() => { if (!disposed) setOpenFailed(true); });
    return () => { disposed = true; opening.abort(); currentSubmission?.close(); current?.close(); };
  }, [snapshot, candidateId, retry]);
  const state = useSyncExternalStore(attempt?.subscribe ?? noSubscribe, attempt?.getState ?? (() => loadingState));
  const attemptDeadlineAt = useSyncExternalStore(attempt?.subscribe ?? noSubscribe, () => attempt?.getDeadlineAt() ?? snapshot.deadlineAt);
  const effectiveDeadlineAt = authoritativeDeadline !== undefined && authoritativeDeadline > Date.parse(attemptDeadlineAt)
    ? new Date(authoritativeDeadline).toISOString() : attemptDeadlineAt;
  const submissionState = useSyncExternalStore(submission?.subscribe ?? noSubscribe, submission?.getState ?? (() => loadingSubmission));
  useEffect(() => {
    if (authoritativeDeadline !== undefined && authoritativeDeadline > Date.parse(attemptDeadlineAt)) {
      attempt?.extendDeadline(new Date(authoritativeDeadline).toISOString());
    }
  }, [attempt, authoritativeDeadline, attemptDeadlineAt]);
  useEffect(() => { onDeadlineChange?.(effectiveDeadlineAt); }, [effectiveDeadlineAt, onDeadlineChange]);
  useEffect(() => { attempt?.setEditingAllowed(answeringAllowed && Boolean(submission?.canEdit)); }, [attempt, submission, answeringAllowed, submissionState.phase]);
  const { remainingMs } = useExamTimer(effectiveDeadlineAt, () => {});
  useEffect(() => {
    if (remainingMs <= 0 && submission) {
      setConfirmOpen(false);
      void submission.recoverFinalization();
    }
  }, [remainingMs, submission]);
  const storageError = openFailed || state.status === "storage-error";
  const recoveryRequired = state.status === "recovery-required";
  const conflict = state.status === "conflict";
  const authenticationRequired = state.status === "auth-required";
  const finalized = state.status === "finalized";
  const canEdit = Boolean(attempt) && Boolean(submission?.canEdit) && !confirmOpen && state.status !== "hydrating" && !storageError && !recoveryRequired && !conflict && !authenticationRequired && !finalized && answeringAllowed && remainingMs > 0;
  const message = storageError ? "Local answer storage failed. Existing answers are retained. Retry storage before continuing."
    : finalized ? "The server has finalized this attempt. Editing is closed. Pending answers are retained; receipt recovery is required."
    : authenticationRequired ? "Sign in again to recover answers. Pending work is retained."
    : conflict ? "The server has a newer answer revision. Your local selection is retained. Confirm before saving it over the recovered server answer, or contact your examiner."
    : recoveryRequired ? "Answer recovery required. Pending answers are retained. Recover answers to check the server before retrying, or contact your examiner."
    : state.status === "reconciling" || state.status === "hydrating" ? "Checking saved answers with the server…"
    : !attempt ? "Loading saved answers…"
    : !answeringAllowed ? "Answering suspended. Saved work and the original exam deadline are retained."
    : remainingMs <= 0 ? "The exam deadline has passed. Editing is closed. Pending answers are retained."
    : state.status === "offline" ? "The exam service cannot be reached. You can keep answering. Your answers are saved on this device and will be sent when the service is reachable."
    : state.status === "saving" ? "Saving answers…" : "Answers saved";
  // Whole-paper validation precedes mapping; no unsupported question is filtered or coerced.
  const questions: ExamQuestion[] = [...snapshot.questions].sort((a, b) => a.position - b.position).map(q => ({
    id: q.attemptQuestionId, kind: q.questionType === "Multiple" ? "multiple" : "single", stem: q.content,
    options: [...q.options].sort((a, b) => a.position - b.position).map(o => ({ id: o.optionId, letter: o.label, text: o.content })),
  }));
  if (submissionState.phase === "submitted") {
    const receipt = <section aria-label="Submission receipt" className="space-y-4 p-6">
    <p role="status">Submission confirmed. Editing is closed.</p>
    {storageError ? <><p role="alert">Local answer storage failed. Retry storage to retain your unapplied selections.</p>
      <Button onClick={() => attempt?.retryStorage()}>Retry storage</Button></> : null}
    {!submissionState.result ? <p>Pending local selections are retained separately and are not confirmed as accepted.</p> : null}
    <dl><dt>Receipt</dt><dd>{submissionState.receipt?.receiptId}</dd><dt>Submitted at</dt><dd>{submissionState.receipt?.submittedAt}</dd></dl>
    {submissionState.outcomes.map(result => <p key={result.operationId}>
      Question {snapshot.questions.find(q => q.attemptQuestionId === result.questionId)?.position}: {result.outcome === "NotApplied" ? "Not applied. Your local answer is retained. Contact your examiner." : result.outcome === "AlreadyAccepted" ? "Already accepted by the server." : "Accepted by the server."}
    </p>)}
    </section>;
    return admission ? <VerifiedRelease key={admission.lockdownId} admission={admission}>{receipt}</VerifiedRelease> : receipt;
  }
  return <>
    <section aria-label="Submission status" className="space-y-4 p-6">
      {submissionState.error ? <p role="alert">{submissionState.error}</p> : submissionState.phase !== "editing" ? <p role="status">Checking submission. Editing remains closed.</p> : null}
      {submissionState.phase === "recovery-required" || submissionState.phase === "storage-error"
        ? <Button onClick={() => void submission?.retry()}>Recover submission</Button>
        : submissionState.phase === "editing" && answeringAllowed ? <Button disabled={!attempt || remainingMs <= 0 || storageError || conflict || authenticationRequired || state.status === "hydrating"}
          onClick={() => setConfirmOpen(true)}>Submit attempt</Button> : null}
    </section>
    <section aria-label="Answer status" className="space-y-4 p-6">
      <p role={storageError || recoveryRequired || conflict || authenticationRequired ? "alert" : "status"}>{message}</p>
      {storageError ? <Button onClick={() => { if (attempt) attempt.retryStorage(); else setRetry(value => value + 1); }}>Retry storage</Button> : null}
      {recoveryRequired || authenticationRequired ? <Button onClick={() => attempt?.recover()}>Recover answers</Button> : null}
      {conflict ? <Button onClick={() => attempt?.confirmConflict()}>Save my retained selection</Button> : null}
    </section>
    <ExamAssessmentPlayer title={title} candidate={{ id: candidateId, name: candidateName ?? candidateId }}
      questions={questions} answers={state.answers} flagged={[]} interactionLocked={!canEdit}
      onGoToSubmission={submission?.canEdit && answeringAllowed ? () => setConfirmOpen(true) : undefined}
      onAnswerChange={(questionId, optionId) => { if (canEdit && submission?.canEdit) attempt?.select(questionId, optionId); }}
      onSelectionChange={(questionId, optionIds) => { if (canEdit && submission?.canEdit) attempt?.setSelection(questionId, optionIds); }}
      onClearAnswer={questionId => { if (canEdit && submission?.canEdit) attempt?.clear(questionId); }} onToggleFlag={() => {}} />
    <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}><DialogContent>
      <DialogTitle>Submit this attempt?</DialogTitle>
      <DialogDescription>Submission closes editing. Pending final answers will be sent with the same durable request until the server confirms their outcome.</DialogDescription>
      <Button onClick={() => setConfirmOpen(false)}>Continue exam</Button>
      <Button disabled={!answeringAllowed || remainingMs <= 0} onClick={() => { setConfirmOpen(false); void submission?.request(); }}>Confirm submission</Button>
    </DialogContent></Dialog>
  </>;
}
