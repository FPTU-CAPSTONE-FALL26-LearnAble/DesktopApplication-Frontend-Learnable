import { useEffect, useState } from "react";
import { useParams } from "react-router";
import type { PlayerAttempt } from "@shared/domain/exam";
import type { AttemptSnapshot } from "@shared/domain/attempt";
import type { Admission, LockdownState } from "@shared/contracts/lockdown";
import type { DeviceResult } from "@shared/domain/devices";
import { Button } from "@/shared/ui/primitives/button";
import type { ExamInfoProps } from "@/shared/ui/patterns/exam/ExamInfo";
import type { PlayerSetting } from "@/shared/ui/patterns/exam/AssessmentPlayerOptions";
import type { PlayerNavigation } from "@/shared/ui/patterns/exam/assessment-player-types";
import { vi } from "@/shared/strings/vi";
import { examPlayerStrings } from "../strings";
import { effectiveDeadline, toExamQuestions, unsupportedQuestionTypes } from "../adapters/attemptSnapshot";
import { CodeNotSaved, type AttemptAnswers } from "../machine/attemptAnswers";
import { attemptGates, attemptProblem, saveStatusText } from "../machine/attemptProblem";
import { runSavedCode } from "../machine/codeRun";
import { useAttemptSnapshot } from "../hooks/useAttemptSnapshot";
import { useAttemptSession } from "../hooks/useAttemptSession";
import { useAttemptGestures } from "../hooks/useAttemptGestures";
import { useOutageAnnouncement } from "../hooks/useOutageAnnouncement";
import { useExamTimer } from "../hooks/useExamTimer";
import { useExamPlayerView } from "../hooks/useExamPlayerView";
import { useEssayDraft } from "../hooks/useEssayDraft";
import { ExamAssessmentPlayer } from "../components/ExamAssessmentPlayer";
import { ProblemDialog, SubmitConfirmDialog } from "../components/AttemptDialogs";
import { ReceiptDetails, ReleaseAfterReceipt, SubmissionReceipt } from "../components/SubmissionReceipt";
import { GestureIndicator } from "../components/GestureIndicator";
import { GestureCamera } from "../components/GestureCamera";

interface AttemptRouteProps {
  admission?: Admission;
  knownAttempt?: PlayerAttempt;
  candidateId?: string;
  candidateName?: string;
  authoritativeDeadline?: number;
  answeringAllowed?: boolean;
  exam?: ExamInfoProps;
  /** The device check's result: gesture settings, and whether the camera and gesture input can be used. */
  deviceResult?: DeviceResult | null;
  /**
   * The lockdown's view of the exam service. When it reports an outage, the app's connectivity banner already speaks,
   * so this screen stays quiet about the same outage (one spoken message per outage).
   */
  connectivity?: LockdownState["connectivity"];
}

export function BackendAttemptRoute({ answeringAllowed = true, deviceResult = null, ...props }: AttemptRouteProps) {
  const { attemptId } = useParams<"attemptId">();
  const loaded = useAttemptSnapshot({
    attemptId, candidateId: props.candidateId, knownAttempt: props.knownAttempt, authoritativeDeadline: props.authoritativeDeadline,
  });

  if (loaded.status === "error") return <main id="main" className="p-6">
    <p role="alert">Unable to load a valid exam attempt. Editing remains blocked. Recover the same attempt; its original deadline remains in effect.</p>
    <Button onClick={loaded.retry}>Try again</Button>
  </main>;
  if (loaded.status === "loading") return <main id="main" className="p-6"><p role="status">Loading exam attempt…</p></main>;

  const { snapshot, candidateId } = loaded;
  const unsupported = unsupportedQuestionTypes(snapshot);
  if (unsupported.length || snapshot.status === "Cancelled") {
    return <ClosedAttempt admission={props.admission} snapshot={snapshot} unsupported={unsupported} authoritativeDeadline={props.authoritativeDeadline} />;
  }
  // An active attempt shows only the exam: time, save state and problems live inside the player.
  return <ActiveAttempt key={JSON.stringify([candidateId, snapshot.attemptId])} {...props} snapshot={snapshot} candidateId={candidateId}
    title={props.knownAttempt?.examName ?? "Unknown"} answeringAllowed={answeringAllowed} deviceResult={deviceResult} />;
}

/** A cancelled attempt, or a paper the player cannot answer. Editing is closed. */
function ClosedAttempt({ admission, snapshot, unsupported, authoritativeDeadline }: {
  admission?: Admission; snapshot: AttemptSnapshot; unsupported: string[]; authoritativeDeadline?: number;
}) {
  if (admission && snapshot.receipt) return <main id="main" className="space-y-4 p-6">
    <ReleaseAfterReceipt admission={admission}><ReceiptDetails receipt={snapshot.receipt} /></ReleaseAfterReceipt>
  </main>;
  const message = snapshot.status === "Submitted" ? admission ? "Checking submission. Editing is closed." : "Attempt submitted. Editing is closed."
    : snapshot.status === "Cancelled" ? "Attempt cancelled. Editing is closed."
    : `Unsupported paper: ${unsupported.join(", ")}. Editing is blocked. Contact your examiner. Your attempt and original deadline remain in effect.`;
  const deadlineAt = effectiveDeadline(snapshot.deadlineAt, authoritativeDeadline);
  return <main id="main" className="space-y-4 p-6">
    <p role={snapshot.status === "Active" ? "alert" : "status"}>{message}</p>
    {/* Internal identifiers are for development only; students never need them. */}
    {import.meta.env.DEV ? <dl>
      <dt>Attempt</dt><dd>{snapshot.attemptId}</dd>
      <dt>Deadline</dt><dd><time dateTime={deadlineAt}>{deadlineAt}</time></dd>
    </dl> : null}
    {snapshot.receipt && !admission ? <ReceiptDetails receipt={snapshot.receipt} /> : null}
  </main>;
}

function ActiveAttempt({ admission, snapshot, candidateId, candidateName, title, authoritativeDeadline, answeringAllowed, deviceResult, connectivity, exam }:
  Omit<AttemptRouteProps, "knownAttempt"> & {
    snapshot: AttemptSnapshot; candidateId: string; title: string; answeringAllowed: boolean; deviceResult: DeviceResult | null;
  }) {
  useEffect(() => { document.title = vi.exam.pageTitle(title); }, [title]);

  // Controlled so gestures can move through Contents, the questions and Review like the keyboard does.
  const [navigation, setNavigation] = useState<PlayerNavigation>({ questionId: null, view: "contents", filter: "all" });
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  // Contrast and Text size are chosen inside the Options overlay; the remaining time is shown or hidden in place.
  const playerView = useExamPlayerView();
  const [timerVisible, setTimerVisible] = useState(true);

  const session = useAttemptSession({ snapshot, candidateId, authoritativeDeadline });
  const { attempt, submission, answers, submissionState, deadlineAt } = session;
  const { remainingMs } = useExamTimer(deadlineAt, () => {});
  const timeUp = remainingMs <= 0;
  // The snapshot has no duration, so the exam opens by saying how much time is left. Fixed at entry: the clock itself
  // is never read out every minute.
  const [entryDescription] = useState(() => examPlayerStrings.entryTimeRemaining(Math.max(1, Math.ceil(remainingMs / 60_000))));

  const lockdownReportsOutage = connectivity !== undefined && connectivity !== "connected";
  useOutageAnnouncement(answers.status, lockdownReportsOutage);

  useEffect(() => {
    attempt?.setEditingAllowed(answeringAllowed && Boolean(submission?.canEdit));
  }, [attempt, submission, answeringAllowed, submissionState.phase]);
  const questions = toExamQuestions(snapshot);
  // Each essay is typed into local text and saved shortly after; everything below saves it first.
  const essays = useEssayDraft({
    questions, answers: answers.answers, save: (questionId, text) => edit(a => a.setText(questionId, text)),
    currentQuestionId: navigation.view === "question" ? navigation.questionId : null,
  });
  useEffect(() => {
    if (timeUp && submission) {
      essays.flush();
      setConfirmOpen(false);
      void submission.recoverFinalization();
    }
  }, [timeUp, submission]);

  const conditions = {
    opened: Boolean(attempt), openFailed: session.openFailed, answers: answers.status,
    submissionOpened: Boolean(submission), submissionCanEdit: Boolean(submission?.canEdit), submission: submissionState,
    answeringAllowed, timeUp, confirmOpen,
  };
  const { storageError, canEdit } = attemptGates(conditions);
  const problem = attemptProblem(conditions, {
    retryStorage: session.retryStorage,
    confirmConflict: () => attempt?.confirmConflict(),
    recoverAnswers: () => attempt?.recover(),
    recoverSubmission: () => void submission?.retry(),
    openSubmit: () => setConfirmOpen(true),
  });
  /** Applies an edit only while the student may answer. */
  const edit = (apply: (attempt: AttemptAnswers) => void) => { if (canEdit && attempt) apply(attempt); };

  // A run tests the program the exam service has saved, so it waits for this edit's save and runs that revision.
  const runCode = async (questionId: string, code: string) => {
    const coding = snapshot.questions.find(q => q.attemptQuestionId === questionId)?.coding;
    if (!attempt || !coding || !canEdit) throw new CodeNotSaved();
    const revision = await attempt.savedRevision(questionId, code);
    return runSavedCode({ attemptId: snapshot.attemptId, questionId }, revision, coding.examples);
  };

  const submitted = submissionState.phase === "submitted";
  const gesture = useAttemptGestures({
    deviceResult,
    canStart: Boolean(attempt) && canEdit,
    blocked: !canEdit || Boolean(problem) || optionsOpen,
    submitted,
    target: {
      questions, navigation, navigate: setNavigation, answers: answers.answers,
      select: (questionId, optionId) => edit(a => a.select(questionId, optionId)),
      setSelection: (questionId, optionIds) => edit(a => a.setSelection(questionId, optionIds)),
    },
  });

  if (submitted) return <SubmissionReceipt admission={admission} snapshot={snapshot} submission={submissionState}
    storageError={storageError} onRetryStorage={() => attempt?.retryStorage()} />;

  const selectSetting = (next: PlayerSetting) => {
    // The button's aria-pressed says whether the time is now hidden.
    if (next === "remainingTime") setTimerVisible(visible => !visible);
  };
  // The bar spans start to the current deadline, so an extension lengthens the whole limit.
  const timeLimit = timerVisible
    ? { remainingMs, totalMs: Math.max(remainingMs, Date.parse(deadlineAt) - Date.parse(snapshot.startedAt)), deadlineAt }
    : undefined;
  const offline = answers.status === "offline";

  return <>
    <GestureCamera videoRef={gesture.videoRef} debug={gesture.debug} settings={gesture.settings} cameraOn={gesture.mode === "gesture"} />
    <ExamAssessmentPlayer focusOnMount entryDescription={entryDescription} title={title}
      candidate={{ id: candidateId, name: candidateName ?? candidateId }}
      questions={questions} answers={essays.answers} flagged={[]} interactionLocked={!canEdit}
      navigation={navigation} onNavigationChange={setNavigation} optionsOpen={optionsOpen} onOptionsOpenChange={setOptionsOpen}
      inputModeIndicator={<GestureIndicator mode={gesture.mode} starting={gesture.starting} onToggle={gesture.toggle} offered={gesture.offered} />}
      timeLimit={timeLimit} exam={exam}
      selectedSetting={timerVisible ? undefined : "remainingTime"} onSelectSetting={selectSetting} {...playerView}
      saveStatus={<>
        <span className="text-base text-muted-foreground">{saveStatusText(Boolean(attempt), answers.status)}</span>
        {/* Going offline is said once, politely, without cutting off what the student is hearing; not when the app's
            connectivity banner is already saying it. */}
        <span role="status" className="sr-only">{offline && !lockdownReportsOutage ? examPlayerStrings.offlineNotice : ""}</span>
      </>}
      feedback={essays.countLine ? <p className="text-right text-base tabular-nums text-muted-foreground">{essays.countLine}</p> : undefined}
      onGoToSubmission={submission?.canEdit && answeringAllowed ? () => { essays.flush(); setConfirmOpen(true); } : undefined}
      onAnswerChange={(questionId, optionId) => edit(a => a.select(questionId, optionId))}
      onSelectionChange={(questionId, optionIds) => edit(a => a.setSelection(questionId, optionIds))}
      onClearAnswer={questionId => edit(a => a.clear(questionId))}
      onCodeChange={(questionId, code) => edit(a => a.setCode(questionId, code))}
      onTextChange={essays.change}
      onRunCode={runCode} onToggleFlag={() => {}} />
    <ProblemDialog problem={confirmOpen ? null : problem} />
    <SubmitConfirmDialog open={confirmOpen} onOpenChange={setConfirmOpen} canConfirm={answeringAllowed && !timeUp}
      onConfirm={() => { essays.flush(); void submission?.request(); }} />
  </>;
}
