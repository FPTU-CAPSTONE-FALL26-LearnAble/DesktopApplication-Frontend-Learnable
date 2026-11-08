import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useParams } from "react-router";
import { getAttempt } from "@/api/attempt";
import type { ExamSession, ExamQuestion } from "@shared/domain/exam";
import { attemptSnapshotSchema } from "@shared/contracts/attempt";
import { Button } from "@/shared/ui/primitives/button";
import { ExamAssessmentPlayer } from "../components/ExamAssessmentPlayer";
import type { AttemptSnapshot } from "@shared/domain/attempt";
import { openAttemptAnswers, type AttemptAnswers, type AttemptAnswersState } from "../machine/attemptAnswers";
import { useExamTimer } from "../hooks/useExamTimer";

/** Backend attempts use revisioned persistence and never mount provisional submission. */
export function BackendAttemptRoute({ knownSession, candidateId, candidateName, authoritativeDeadline, answeringAllowed = true }: {
  knownSession?: ExamSession; candidateId?: string; candidateName?: string; authoritativeDeadline?: number; answeringAllowed?: boolean;
}) {
  const { sessionId } = useParams<"sessionId">();
  const known = knownSession?.sessionId === sessionId ? knownSession?.attempt : undefined;
  const query = useQuery({ queryKey: ["backend-attempt", candidateId, sessionId],
    queryFn: () => getAttempt(sessionId!), enabled: Boolean(candidateId && sessionId && !known), retry: false });
  const source = known ?? query.data;
  const parsed = useMemo(() => attemptSnapshotSchema.safeParse(source), [source]);
  if (!candidateId || !sessionId || query.isError || (known && !parsed.success)
    || (parsed.success && (parsed.data.attemptId !== sessionId
      || (authoritativeDeadline !== undefined && Date.parse(parsed.data.deadlineAt) !== authoritativeDeadline)))) return <main id="main" className="p-6">
    <p role="alert">Unable to load a valid exam attempt. Editing remains blocked. Recover the same attempt; its original deadline remains in effect.</p>
    <Button onClick={() => void query.refetch()}>Try again</Button>
  </main>;
  if (!parsed.success) return <main id="main" className="p-6"><p role="status">Loading exam attempt…</p></main>;
  const snapshot = parsed.data;
  const unsupported = [...new Set(snapshot.questions.filter(q => q.questionType !== "Single").map(q => q.questionType))];
  const message = snapshot.status === "Submitted" ? "Attempt submitted. Editing is closed."
    : snapshot.status === "Cancelled" ? "Attempt cancelled. Editing is closed."
    : unsupported.length ? `Unsupported paper: ${unsupported.join(", ")}. Editing is blocked. Contact your examiner. Your attempt and original deadline remain in effect.`
    : "Your attempt and original deadline remain in effect.";
  const details = <>
    <p role={unsupported.length && snapshot.status === "Active" ? "alert" : "status"}>{message}</p>
    <dl><dt>Attempt</dt><dd>{snapshot.attemptId}</dd><dt>Deadline</dt><dd><time dateTime={snapshot.deadlineAt}>{snapshot.deadlineAt}</time></dd>
      {snapshot.receipt ? <><dt>Receipt</dt><dd>{snapshot.receipt.receiptId}</dd><dt>Submitted at</dt><dd>{snapshot.receipt.submittedAt}</dd></> : null}</dl>
  </>;
  if (unsupported.length || snapshot.status !== "Active") return <main id="main" className="space-y-4 p-6">{details}</main>;
  return <>
    <section aria-label="Attempt status" className="space-y-4 p-6">{details}</section>
    <ActiveAttempt key={JSON.stringify([candidateId, snapshot.attemptId])} snapshot={snapshot}
      candidateId={candidateId} candidateName={candidateName} title={knownSession?.examName ?? "Unknown"} answeringAllowed={answeringAllowed} />
  </>;
}

const loadingState: AttemptAnswersState = { status: "saving", answers: {} };
const noSubscribe = () => () => {};
function ActiveAttempt({ snapshot, candidateId, candidateName, title, answeringAllowed }: {
  snapshot: AttemptSnapshot; candidateId: string; candidateName?: string; title: string; answeringAllowed: boolean;
}) {
  const [attempt, setAttempt] = useState<AttemptAnswers | null>(null);
  const [openFailed, setOpenFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let current: AttemptAnswers | undefined;
    let disposed = false;
    const opening = new AbortController();
    setAttempt(null);
    setOpenFailed(false);
    void openAttemptAnswers(snapshot, candidateId, undefined, false, opening.signal).then(value => {
      current = value;
      if (disposed) value.close(); else setAttempt(value);
    }).catch(() => { if (!disposed) setOpenFailed(true); });
    return () => { disposed = true; opening.abort(); current?.close(); };
  }, [snapshot, candidateId, retry]);
  useEffect(() => { attempt?.setEditingAllowed(answeringAllowed); }, [attempt, answeringAllowed]);
  const state = useSyncExternalStore(attempt?.subscribe ?? noSubscribe, attempt?.getState ?? (() => loadingState));
  const { remainingMs } = useExamTimer(snapshot.deadlineAt, () => {});
  const storageError = openFailed || state.status === "storage-error";
  const recoveryRequired = state.status === "recovery-required";
  const conflict = state.status === "conflict";
  const authenticationRequired = state.status === "auth-required";
  const finalized = state.status === "finalized";
  const canEdit = Boolean(attempt) && state.status !== "hydrating" && !storageError && !recoveryRequired && !conflict && !authenticationRequired && !finalized && answeringAllowed && remainingMs > 0;
  const message = storageError ? "Local answer storage failed. Existing answers are retained. Retry storage before continuing."
    : finalized ? "The server has finalized this attempt. Editing is closed. Pending answers are retained; receipt recovery is required."
    : authenticationRequired ? "Sign in again to recover answers. Pending work is retained."
    : conflict ? "The server has a newer answer revision. Your local selection is retained. Confirm before saving it over the recovered server answer, or contact your examiner."
    : recoveryRequired ? "Answer recovery required. Pending answers are retained. Recover answers to check the server before retrying, or contact your examiner."
    : state.status === "reconciling" || state.status === "hydrating" ? "Checking saved answers with the server…"
    : !attempt ? "Loading saved answers…"
    : !answeringAllowed ? "Answering suspended. Saved work and the original exam deadline are retained."
    : remainingMs <= 0 ? "The exam deadline has passed. Editing is closed. Pending answers are retained."
    : state.status === "saving" ? "Saving answers…" : "Answers saved";
  // Whole-paper validation precedes mapping; no unsupported question is filtered or coerced.
  const questions: ExamQuestion[] = [...snapshot.questions].sort((a, b) => a.position - b.position).map(q => ({
    id: q.attemptQuestionId, kind: "single", stem: q.content,
    options: [...q.options].sort((a, b) => a.position - b.position).map(o => ({ id: o.optionId, letter: o.label, text: o.content })),
  }));
  return <>
    <section aria-label="Answer status" className="space-y-4 p-6">
      <p role={storageError || recoveryRequired || conflict || authenticationRequired ? "alert" : "status"}>{message}</p>
      {storageError ? <Button onClick={() => { if (attempt) attempt.retryStorage(); else setRetry(value => value + 1); }}>Retry storage</Button> : null}
      {recoveryRequired || authenticationRequired ? <Button onClick={() => attempt?.recover()}>Recover answers</Button> : null}
      {conflict ? <Button onClick={() => attempt?.confirmConflict()}>Save my retained selection</Button> : null}
    </section>
    <ExamAssessmentPlayer title={title} candidate={{ id: candidateId, name: candidateName ?? candidateId }}
      questions={questions} answers={state.answers} flagged={[]} interactionLocked={!canEdit}
      onAnswerChange={(questionId, optionId) => { if (canEdit) attempt?.select(questionId, optionId); }} onToggleFlag={() => {}} />
  </>;
}
