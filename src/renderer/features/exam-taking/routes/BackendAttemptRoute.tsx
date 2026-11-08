import { useQuery } from "@tanstack/react-query";
import { useParams } from "react-router";
import { getAttempt } from "@/api/attempt";
import type { ExamSession, ExamQuestion } from "@shared/domain/exam";
import { attemptSnapshotSchema } from "@shared/contracts/attempt";
import { Button } from "@/shared/ui/primitives/button";
import { ExamAssessmentPlayer } from "../components/ExamAssessmentPlayer";

/** This slice never mounts provisional persistence, timer submission or proctoring writes. */
export function BackendAttemptRoute({ knownSession, candidateId, candidateName, authoritativeDeadline }: {
  knownSession?: ExamSession; candidateId?: string; candidateName?: string; authoritativeDeadline?: number;
}) {
  const { sessionId } = useParams<"sessionId">();
  const known = knownSession?.sessionId === sessionId ? knownSession?.attempt : undefined;
  const query = useQuery({ queryKey: ["backend-attempt", candidateId, sessionId],
    queryFn: () => getAttempt(sessionId!), enabled: Boolean(candidateId && sessionId && !known), retry: false });
  const parsed = attemptSnapshotSchema.safeParse(known ?? query.data);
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
    : "Answer editing is unavailable until compatible answer saving and recovery are connected. Your attempt and original deadline remain in effect.";
  const details = <>
    <p role={unsupported.length && snapshot.status === "Active" ? "alert" : "status"}>{message}</p>
    <dl><dt>Attempt</dt><dd>{snapshot.attemptId}</dd><dt>Deadline</dt><dd><time dateTime={snapshot.deadlineAt}>{snapshot.deadlineAt}</time></dd>
      {snapshot.receipt ? <><dt>Receipt</dt><dd>{snapshot.receipt.receiptId}</dd><dt>Submitted at</dt><dd>{snapshot.receipt.submittedAt}</dd></> : null}</dl>
  </>;
  if (unsupported.length || snapshot.status !== "Active") return <main id="main" className="space-y-4 p-6">{details}</main>;
  // Whole-paper validation precedes mapping; no unsupported question is filtered or coerced.
  const questions: ExamQuestion[] = [...snapshot.questions].sort((a, b) => a.position - b.position).map(q => ({
    id: q.attemptQuestionId, kind: "single", stem: q.content,
    options: [...q.options].sort((a, b) => a.position - b.position).map(o => ({ id: o.optionId, letter: o.label, text: o.content })),
  }));
  const answers = Object.fromEntries(snapshot.answers.flatMap(a => a.answer.selectedOptionIds?.length ? [[a.attemptQuestionId, a.answer.selectedOptionIds[0]]] : []));
  return <>
    <section aria-label="Attempt status" className="space-y-4 p-6">{details}</section>
    <ExamAssessmentPlayer title={knownSession?.examName ?? "Unknown"} candidate={{ id: candidateId, name: candidateName ?? candidateId }}
      questions={questions} answers={answers} flagged={[]} interactionLocked status="Editing unavailable"
      onAnswerChange={() => {}} onToggleFlag={() => {}} />
  </>;
}
