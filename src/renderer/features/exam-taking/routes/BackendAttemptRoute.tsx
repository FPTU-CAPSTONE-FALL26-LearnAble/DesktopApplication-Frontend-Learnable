import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useParams } from "react-router";
import { getAttempt } from "@/api/attempt";
import type { PlayerAttempt, ExamQuestion } from "@shared/domain/exam";
import { attemptSnapshotSchema } from "@shared/contracts/attempt";
import { Button } from "@/shared/ui/primitives/button";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/shared/ui/primitives/dialog";
import { AlertDialog, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/shared/ui/primitives/alert-dialog";
import type { ExamInfoProps } from "@/shared/ui/patterns/exam/ExamInfo";
import { ExamAssessmentPlayer } from "../components/ExamAssessmentPlayer";
import type { PlayerSetting } from "@/shared/ui/patterns/exam/AssessmentPlayerOptions";
import { announce } from "@/shared/a11y/announcer";
import { vi } from "@/shared/strings/vi";
import { examPlayerStrings } from "../strings";
import type { AttemptSnapshot } from "@shared/domain/attempt";
import { CodeNotSaved, openAttemptAnswers, type AttemptAnswers, type AttemptAnswersState } from "../machine/attemptAnswers";
import { runSavedCode } from "../machine/codeRun";
import { useExamTimer } from "../hooks/useExamTimer";
import { useExamPlayerView } from "../hooks/useExamPlayerView";
import { openBackendSubmission, type BackendSubmission, type BackendSubmissionState } from "../machine/backendSubmission";

import type { Admission, LockdownState } from "@shared/contracts/lockdown";
import type { DeviceResult } from "@shared/domain/devices";
import type { PlayerNavigation } from "@/shared/ui/patterns/exam/assessment-player-types";
import { VerifiedRelease } from "../components/VerifiedRelease";
import { GestureIndicator } from "../components/GestureIndicator";
import { GestureCamera, GESTURE_PREVIEW } from "../components/GestureCamera";
import { useGestureInput } from "../hooks/useGestureInput";
import { applyGestureAction, readFocusedContent } from "../gestureActions";
import { DEFAULT_GESTURE_SETTINGS } from "@shared/domain/gestures";
export function BackendAttemptRoute({ admission, knownAttempt, candidateId, candidateName, authoritativeDeadline, answeringAllowed = true, deviceResult = null, connectivity, exam }: {
  admission?: Admission; knownAttempt?: PlayerAttempt; candidateId?: string; candidateName?: string; authoritativeDeadline?: number; answeringAllowed?: boolean; exam?: ExamInfoProps;
  /** The device check's result: gesture settings, and whether the camera and gesture input can be used. */
  deviceResult?: DeviceResult | null;
  /**
   * The lockdown's view of the exam service. When it reports an outage, the app's connectivity banner already speaks,
   * so this screen stays quiet about the same outage (one spoken message per outage).
   */
  connectivity?: LockdownState["connectivity"];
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
  // Single choice, multiple response and C Coding are answerable. An essay question, or a Coding question in another
  // language, blocks the whole paper.
  const unsupported = [...new Set(snapshot.questions.filter(q => q.questionType === "Essay"
    || (q.questionType === "Coding" && !isC(q))).map(q => q.questionType))];
  const message = snapshot.status === "Submitted" ? admission ? "Checking submission. Editing is closed." : "Attempt submitted. Editing is closed."
    : snapshot.status === "Cancelled" ? "Attempt cancelled. Editing is closed."
    : unsupported.length ? `Unsupported paper: ${unsupported.join(", ")}. Editing is blocked. Contact your examiner. Your attempt and original deadline remain in effect.`
    : "Your attempt and original deadline remain in effect.";
  const details = <>
    <p role={unsupported.length && snapshot.status === "Active" ? "alert" : "status"}>{message}</p>
    {/* Internal identifiers are for development only; students never need them. */}
    {import.meta.env.DEV ? <dl><dt>Attempt</dt><dd>{snapshot.attemptId}</dd><dt>Deadline</dt><dd><time dateTime={displayedDeadlineAt}>{displayedDeadlineAt}</time></dd></dl> : null}
    {snapshot.receipt && !admission ? <dl><dt>Receipt</dt><dd>{snapshot.receipt.receiptId}</dd><dt>Submitted at</dt><dd>{snapshot.receipt.submittedAt}</dd></dl> : null}
  </>;
  if (unsupported.length || snapshot.status === "Cancelled") return <main id="main" className="space-y-4 p-6">
    {admission && snapshot.receipt ? <VerifiedRelease key={admission.lockdownId} admission={admission}>
      <dl><dt>Receipt</dt><dd>{snapshot.receipt.receiptId}</dd><dt>Submitted at</dt><dd>{snapshot.receipt.submittedAt}</dd></dl>
    </VerifiedRelease> : details}
  </main>;
  // An active attempt shows only the exam: time, save state and problems live inside the player.
  return <>
    <ActiveAttempt admission={admission} key={JSON.stringify([candidateId, snapshot.attemptId])} snapshot={snapshot}
      candidateId={candidateId} candidateName={candidateName} title={knownAttempt?.examName ?? "Unknown"} authoritativeDeadline={authoritativeDeadline}
      answeringAllowed={answeringAllowed} onDeadlineChange={setLiveDeadlineAt} deviceResult={deviceResult} connectivity={connectivity} exam={exam} />
  </>;
}

const loadingState: AttemptAnswersState = { status: "saving", answers: {} };
const loadingSubmission: BackendSubmissionState = { phase: "preparing", result: null, receipt: null, outcomes: [], error: null };
const noSubscribe = () => () => {};
function ActiveAttempt({ admission, snapshot, candidateId, candidateName, title, authoritativeDeadline, answeringAllowed, onDeadlineChange, deviceResult, connectivity, exam }: {
  admission?: Admission; snapshot: AttemptSnapshot; candidateId: string; candidateName?: string; title: string; authoritativeDeadline?: number; answeringAllowed: boolean; onDeadlineChange?: (deadlineAt: string) => void;
  deviceResult: DeviceResult | null; connectivity?: LockdownState["connectivity"]; exam?: ExamInfoProps;
}) {
  useEffect(() => { document.title = vi.exam.pageTitle(title); }, [title]);
  // Controlled so gestures can move through Contents, the questions and Review like the keyboard does.
  const [navigation, setNavigation] = useState<PlayerNavigation>({ questionId: null, view: "contents", filter: "all" });
  const [optionsOpen, setOptionsOpen] = useState(false);
  // Contrast and Text size are chosen inside the Options overlay; the remaining time is shown or hidden in place.
  const playerView = useExamPlayerView();
  const [timerVisible, setTimerVisible] = useState(true);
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
  // The snapshot has no duration, so the exam opens by saying how much time is left. Fixed at entry: the clock itself
  // is never read out every minute.
  const [entryDescription] = useState(() => examPlayerStrings.entryTimeRemaining(Math.max(1, Math.ceil(remainingMs / 60_000))));
  // One spoken message per outage: the app's connectivity banner speaks when the lockdown reports one.
  const lockdownReportsOutage = connectivity !== undefined && connectivity !== "connected";
  const offline = state.status === "offline";
  const outageSpokenElsewhere = useRef(false);
  const wasOffline = useRef(false);
  useEffect(() => {
    if (offline && !wasOffline.current) outageSpokenElsewhere.current = lockdownReportsOutage;
    else if (offline && lockdownReportsOutage) outageSpokenElsewhere.current = true;
    if (!offline && wasOffline.current && (state.status === "saving" || state.status === "saved")
      && !outageSpokenElsewhere.current && !lockdownReportsOutage) announce(examPlayerStrings.backOnline);
    wasOffline.current = offline;
  }, [offline, lockdownReportsOutage, state.status]);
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
  const canSubmit = Boolean(attempt) && submissionState.phase === "editing" && answeringAllowed && remainingMs > 0
    && !storageError && !conflict && !authenticationRequired && state.status !== "hydrating";
  const submitAction: ProblemAction = { label: "Submit attempt", onPress: () => setConfirmOpen(true) };
  /**
   * Anything that stops the student answering is a dialog in the middle of the screen, with what to do next. It
   * cannot be dismissed: it closes when the problem is resolved.
   */
  const problem: Problem | null = storageError ? {
      title: "Answers could not be stored",
      message: "Local answer storage failed. Existing answers are retained. Retry storage before continuing.",
      actions: [{ label: "Retry storage", onPress: () => { if (attempt) attempt.retryStorage(); else setRetry(value => value + 1); } }] }
    : finalized ? {
      title: "This attempt is closed",
      message: "The server has finalized this attempt. Editing is closed. Pending answers are retained; receipt recovery is required.",
      actions: canSubmit ? [submitAction] : [] }
    // A refused sign-in is handled by the app's own "Sign in again" panel, which must stay reachable.
    : authenticationRequired ? null
    : conflict ? {
      title: "Your answer changed on the server",
      message: "The server has a newer answer revision. Your local selection is retained. Confirm before saving it over the recovered server answer, or contact your examiner.",
      actions: [{ label: "Save my retained selection", onPress: () => attempt?.confirmConflict() }] }
    : recoveryRequired ? {
      title: "Answers need recovering",
      message: "Answer recovery required. Pending answers are retained. Recover answers to check the server before retrying, or contact your examiner.",
      actions: [{ label: "Recover answers", onPress: () => attempt?.recover() }, ...(canSubmit ? [submitAction] : [])] }
    : submissionState.error || submissionState.phase === "recovery-required" || submissionState.phase === "storage-error" ? {
      title: "Submission problem",
      message: submissionState.error ?? "Your submission could not be confirmed. Your answers are retained.",
      actions: [{ label: "Recover submission", onPress: () => void submission?.retry() }] }
    : attempt && remainingMs <= 0 ? {
      title: "Time is up",
      message: "The exam deadline has passed. Editing is closed. Pending answers are retained.", actions: [] }
    // Paused answering (suspension, re-sign-in, lost connection) is explained by the host's own panels, which stay
    // reachable; a dialog here would cover them.
    : submission && submissionState.phase !== "editing" ? {
      title: "Submitting your exam", message: "Checking submission. Editing remains closed.", actions: [] }
    : null;
  // Ordinary save state, shown quietly in the top bar.
  const saveStatus = state.status === "reconciling" || state.status === "hydrating" ? "Checking saved answers…"
    : !attempt ? "Loading saved answers…"
    : state.status === "offline" ? "Offline. Answers are kept on this device."
    : state.status === "saving" ? "Saving answers…" : "Answers saved";
  // Whole-paper validation precedes mapping; no unsupported question is filtered or coerced.
  const questions: ExamQuestion[] = [...snapshot.questions].sort((a, b) => a.position - b.position).map(q => q.coding ? {
    id: q.attemptQuestionId, kind: "coding", stem: codingStatement(q.content, q.coding), options: [],
    coding: { samples: q.coding.examples.map(e => ({ input: e.input, output: e.expectedOutput })), starterCode: q.coding.starterCode },
  } : {
    id: q.attemptQuestionId, kind: q.questionType === "Multiple" ? "multiple" : "single", stem: q.content,
    options: [...q.options].sort((a, b) => a.position - b.position).map(o => ({ id: o.optionId, letter: o.label, text: o.content })),
  });
  // A run tests the program the exam service has saved, so it waits for this edit's save and runs that revision.
  const runCode = async (questionId: string, code: string) => {
    const coding = snapshot.questions.find(q => q.attemptQuestionId === questionId)?.coding;
    if (!attempt || !coding || !canEdit || !submission?.canEdit) throw new CodeNotSaved();
    const revision = await attempt.savedRevision(questionId, code);
    return runSavedCode({ attemptId: snapshot.attemptId, questionId }, revision, coding.examples);
  };
  // Gestures act only while the student could do the same by keyboard: no dialog or Options menu open.
  const gestureBlocked = useRef(true);
  gestureBlocked.current = !canEdit || Boolean(problem) || optionsOpen;
  const selectSetting = (next: PlayerSetting) => {
    if (next !== "remainingTime") return;
    // The button's aria-pressed says whether the time is now hidden.
    setTimerVisible(visible => !visible);
  };
  const submitted = submissionState.phase === "submitted";
  const gesture = useGestureInput({
    // Without a device check (development preview) the built-in gesture settings apply.
    settings: deviceResult?.gestures ?? DEFAULT_GESTURE_SETTINGS,
    cameraDeviceId: deviceResult?.cameraDeviceId ?? null,
    debug: GESTURE_PREVIEW,
    autoStart: Boolean(attempt) && canEdit && Boolean(deviceResult?.cameraOk && deviceResult.gestureAvailable),
    onAction: (action) => {
      // Reading changes nothing, so it works whatever is open.
      if (action === "read") { readFocusedContent(); return; }
      if (gestureBlocked.current) return;
      applyGestureAction(action, {
        questions, navigation, navigate: setNavigation, answers: state.answers,
        select: (questionId, optionId) => { if (submission?.canEdit) attempt?.select(questionId, optionId); },
        setSelection: (questionId, optionIds) => { if (submission?.canEdit) attempt?.setSelection(questionId, optionIds); },
      });
    },
  });
  // The camera goes off once the attempt is submitted; the receipt needs no gestures.
  const { mode: gestureMode, toggle: toggleGesture } = gesture;
  useEffect(() => { if (submitted && gestureMode === "gesture") toggleGesture(); }, [submitted, gestureMode, toggleGesture]);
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
    <GestureCamera videoRef={gesture.videoRef} debug={gesture.debug} settings={deviceResult?.gestures ?? DEFAULT_GESTURE_SETTINGS} cameraOn={gesture.mode === "gesture"} />
    <ExamAssessmentPlayer focusOnMount entryDescription={entryDescription} title={title} candidate={{ id: candidateId, name: candidateName ?? candidateId }}
      questions={questions} answers={state.answers} flagged={[]} interactionLocked={!canEdit}
      navigation={navigation} onNavigationChange={setNavigation} optionsOpen={optionsOpen} onOptionsOpenChange={setOptionsOpen}
      inputModeIndicator={<GestureIndicator mode={gesture.mode} starting={gesture.starting} onToggle={gesture.toggle} offered={gesture.offered} />}
      /* The bar spans start to the current deadline, so an extension lengthens the whole limit. */
      timeLimit={timerVisible ? { remainingMs, totalMs: Math.max(remainingMs, Date.parse(effectiveDeadlineAt) - Date.parse(snapshot.startedAt)), deadlineAt: effectiveDeadlineAt } : undefined}
      exam={exam}
      selectedSetting={timerVisible ? undefined : "remainingTime"} onSelectSetting={selectSetting} {...playerView}
      saveStatus={<>
        <span className="text-base text-muted-foreground">{saveStatus}</span>
        {/* Going offline is said once, politely, without cutting off what the student is hearing; not when the app's
            connectivity banner is already saying it. */}
        <span role="status" className="sr-only">{offline && !lockdownReportsOutage ? examPlayerStrings.offlineNotice : ""}</span>
      </>}
      onGoToSubmission={submission?.canEdit && answeringAllowed ? () => setConfirmOpen(true) : undefined}
      onAnswerChange={(questionId, optionId) => { if (canEdit && submission?.canEdit) attempt?.select(questionId, optionId); }}
      onSelectionChange={(questionId, optionIds) => { if (canEdit && submission?.canEdit) attempt?.setSelection(questionId, optionIds); }}
      onClearAnswer={questionId => { if (canEdit && submission?.canEdit) attempt?.clear(questionId); }}
      onCodeChange={(questionId, code) => { if (canEdit && submission?.canEdit) attempt?.setCode(questionId, code); }}
      onRunCode={runCode} onToggleFlag={() => {}} />
    <AlertDialog open={Boolean(problem) && !confirmOpen} onOpenChange={() => {}}>
      {/* Focus goes to the dialog itself, so a screen reader or Read aloud says its title and message; a new problem
          mounts a new dialog and is read again. Radix would otherwise look for a Cancel button, which these have none of. */}
      {problem ? <AlertDialogContent key={problem.title}
        onOpenAutoFocus={event => { event.preventDefault(); (event.currentTarget as HTMLElement).focus(); }}>
        <AlertDialogHeader>
          <AlertDialogTitle>{problem.title}</AlertDialogTitle>
          <AlertDialogDescription>{problem.message}</AlertDialogDescription>
        </AlertDialogHeader>
        {problem.actions.length ? <AlertDialogFooter>
          {problem.actions.map(action => <Button key={action.label} onClick={action.onPress}>{action.label}</Button>)}
        </AlertDialogFooter> : null}
      </AlertDialogContent> : null}
    </AlertDialog>
    <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}><DialogContent>
      <DialogTitle>Submit this attempt?</DialogTitle>
      <DialogDescription>Submission closes editing. Pending final answers will be sent with the same durable request until the server confirms their outcome.</DialogDescription>
      <Button onClick={() => setConfirmOpen(false)}>Continue exam</Button>
      <Button disabled={!answeringAllowed || remainingMs <= 0} onClick={() => { setConfirmOpen(false); void submission?.request(); }}>Confirm submission</Button>
    </DialogContent></Dialog>
  </>;
}

/** The player edits C only: the runtime the editor opens in must be a C one. */
const isC = (question: AttemptSnapshot["questions"][number]) => question.coding?.languageCode.startsWith("c-") ?? false;
/** The problem text, then its Input, Output and Constraints, and the run limits, as limited Markdown. */
function codingStatement(content: string, coding: NonNullable<AttemptSnapshot["questions"][number]["coding"]>) {
  const sections = [[examPlayerStrings.codingInput, coding.inputDescription], [examPlayerStrings.codingOutput, coding.outputDescription],
    [examPlayerStrings.codingConstraints, coding.constraints]].filter(([, text]) => text.trim());
  return [content, ...sections.map(([label, text]) => `**${label}**\n\n${text}`),
    examPlayerStrings.codingLimits(coding.cpuSeconds, coding.memoryKb)].join("\n\n");
}

interface ProblemAction { label: string; onPress: () => void }
interface Problem { title: string; message: string; actions: ProblemAction[] }
