import { useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "react-router";
import { Button } from "@/shared/ui/primitives/button";
import { Dialog, DialogContent, DialogTitle, DialogDescription, DialogClose } from "@/shared/ui/primitives/dialog";
import { SaveStatus } from "@/shared/ui/patterns/exam/SaveStatus";
import type { PlayerNavigation } from "@/shared/ui/patterns/exam/assessment-player-types";
import type { PlayerSetting } from "@/shared/ui/patterns/exam/AssessmentPlayerOptions";
import { announce } from "@/shared/a11y/announcer";
import { vi } from "@/shared/strings/vi";
import type { PlayerAttempt } from "@shared/domain/exam";
import type { Admission } from "@shared/contracts/lockdown";
import type { DeviceResult } from "@shared/domain/devices";
import { DEFAULT_GESTURE_SETTINGS } from "@shared/domain/gestures";
import { useAttemptInfo, useAttemptQuestions } from "../api/useAttempt";
import { useAutoSave } from "../hooks/useAutoSave";
import { useExamTimer } from "../hooks/useExamTimer";
import { useSubmission } from "../hooks/useSubmission";
import { useGestureInput } from "../hooks/useGestureInput";
import type { SubmissionReceipt } from "../persistence/attemptStorage";
import { ExamAssessmentPlayer } from "../components/ExamAssessmentPlayer";
import { ExamPlayerSettings } from "../components/ExamPlayerSettings";
import { ExamReceipt } from "../components/ExamReceipt";
import { ExamTimer } from "../components/ExamTimer";
import { GestureIndicator } from "../components/GestureIndicator";
import { LegacyAnswersNeedOwnership } from "@/lib/autosave/answerStorage";
import { VerifiedRelease } from "../components/VerifiedRelease";
import { BackendAttemptRoute } from "./BackendAttemptRoute";

/** Configured "select option A–D" gestures, as the displayed position of the option. */
const OPTION_INDEX = { optionA: 0, optionB: 1, optionC: 2, optionD: 3 } as const;

interface Props {
  admission?: Admission;
  backendAttempt?: boolean;
  demoSession?: boolean;
  answeringAllowed?: boolean;
  authoritativeDeadline?: number;
  knownAttempt?: PlayerAttempt;
  deviceResult?: DeviceResult | null;
  candidateId?: string;
  candidateName?: string;
  onExit?: () => Promise<void>;
}

/** Guarded live player. App composition supplies identity and the exam-day handoff. */
export function ExamRoute(props: Props = {}) {
  return props.backendAttempt || props.knownAttempt?.attempt
    ? <BackendAttemptRoute admission={props.admission} knownAttempt={props.knownAttempt} candidateId={props.candidateId} candidateName={props.candidateName} authoritativeDeadline={props.authoritativeDeadline} answeringAllowed={props.answeringAllowed} />
    : <LegacyExamRoute {...props} />;
}

function LegacyExamRoute({ admission, demoSession = false, knownAttempt, deviceResult = null, candidateId, candidateName, onExit, answeringAllowed = true, authoritativeDeadline }: Props) {
  const { attemptId } = useParams<"attemptId">();
  const known = knownAttempt?.attemptId === attemptId ? knownAttempt : undefined;
  const attemptQuery = useAttemptInfo(attemptId, known);
  const attempt = known ?? attemptQuery.data;
  if (!attemptId || !candidateId || attemptQuery.isError) {
    return <main id="main" className="flex flex-col items-start gap-4 p-6">
      <p role="alert">{vi.errors.server}</p>
      {attemptId ? <Button variant="secondary" onClick={() => void attemptQuery.refetch()}>{vi.common.retry}</Button> : null}
    </main>;
  }
  if (!attempt) return <main id="main" className="p-6"><p role="status">{vi.common.loading}</p></main>;
  return <ExamFlow admission={admission} demoSession={demoSession} key={JSON.stringify([candidateId, attemptId])} attemptId={attemptId} attempt={authoritativeDeadline === undefined ? attempt : { ...attempt, endsAt: new Date(authoritativeDeadline).toISOString() }} answeringAllowed={answeringAllowed}
    deviceResult={deviceResult} candidate={{ id: candidateId, name: candidateName ?? candidateId }} onExit={onExit} />;
}

function ExamFlow({ admission, demoSession, attemptId, attempt, deviceResult, candidate, onExit, answeringAllowed }: {
  answeringAllowed: boolean;
  demoSession: boolean;
  admission?: Admission;
  attemptId: string; attempt: PlayerAttempt; deviceResult: DeviceResult | null;
  candidate: { id: string; name: string }; onExit?: () => Promise<void>;
}) {
  const [receipt, setReceipt] = useState<SubmissionReceipt | null>(null);
  useEffect(() => { document.title = vi.exam.pageTitle(attempt.examName); }, [attempt.examName]);
  useEffect(() => { window.learnable?.examStarted(); }, [attemptId]);
  if (receipt) {
    const details = <ExamReceipt title={attempt.examName} receipt={receipt} onExit={onExit} />;
    return admission ? <VerifiedRelease key={admission.lockdownId} admission={admission} demoSession={demoSession}>{details}</VerifiedRelease> : details;
  }
  return <ExamScreen admission={admission} attemptId={attemptId} attempt={attempt} deviceResult={deviceResult} candidate={candidate} onSubmitted={setReceipt} answeringAllowed={answeringAllowed} />;
}

function ExamScreen({ admission, attemptId, attempt, deviceResult, candidate, onSubmitted, answeringAllowed }: {
  answeringAllowed: boolean;
  admission?: Admission;
  attemptId: string; attempt: PlayerAttempt; deviceResult: DeviceResult | null;
  candidate: { id: string; name: string }; onSubmitted: (receipt: SubmissionReceipt) => void;
}) {
  const questionsQuery = useAttemptQuestions(attemptId);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [setting, setSetting] = useState<"contrast" | "textSize" | null>(null);
  const [timerVisible, setTimerVisible] = useState(true);
  const [recoveringLegacy, setRecoveringLegacy] = useState(false);
  const network = useNetworkStatus();
  const autosave = useAutoSave(attemptId, candidate.id);
  const submission = useSubmission(attemptId, candidate.id, autosave.rehydrated, autosave.waitForSaved, onSubmitted, admission?.deadline);
  const questions = useMemo(() => questionsQuery.data ?? [], [questionsQuery.data]);
  const navigation = submission.record.navigation;
  const currentIndex = Math.max(0, questions.findIndex((q) => q.id === navigation.questionId));
  const question = questions[currentIndex];

  // Refs also block events arriving between a dialog action and React's next render.
  const overlayBlocked = useRef(false);
  overlayBlocked.current = confirmOpen || optionsOpen || setting !== null;
  const closeOverlays = () => { overlayBlocked.current = true; setConfirmOpen(false); setOptionsOpen(false); setSetting(null); };
  const { remainingMs } = useExamTimer(attempt.endsAt, () => { closeOverlays(); void submission.expire(); });
  const expired = remainingMs <= 0;
  const canEdit = () => answeringAllowed && !expired && submission.canEdit() && !autosave.error;
  const navigate = (next: PlayerNavigation) => {
    if (overlayBlocked.current) return;
    submission.navigate(next);
  };
  const goTo = (index: number) => {
    if (questions[index]) navigate({ ...navigation, questionId: questions[index].id, view: "question" });
  };
  const ready = questionsQuery.isSuccess && autosave.rehydrated && !autosave.error && submission.phase !== "loading";
  const gesture = useGestureInput({
    // Without a device check (development preview) the built-in gesture settings apply.
    settings: deviceResult?.gestures ?? DEFAULT_GESTURE_SETTINGS,
    cameraDeviceId: deviceResult?.cameraDeviceId ?? null,
    autoStart: ready && canEdit() && Boolean(deviceResult?.cameraOk && deviceResult.gestureAvailable),
    onAction: (action) => {
      if (!canEdit() || overlayBlocked.current) return;
      if (action === "next") {
        if (navigation.view === "contents") goTo(0);
        else if (navigation.view === "question" && currentIndex === questions.length - 1) navigate({ ...navigation, view: "review" });
        else if (navigation.view === "question") goTo(currentIndex + 1);
      }
      if (action === "prev") {
        if (navigation.view === "review") goTo(questions.length - 1);
        else if (navigation.view === "question" && currentIndex === 0) navigate({ ...navigation, view: "contents" });
        else if (navigation.view === "question") goTo(currentIndex - 1);
      }
      if (action === "confirm" && navigation.view === "question" && question) {
        const ids = question.options.map((option) => option.id);
        const nextId = ids[(ids.indexOf(autosave.answers[question.id] ?? "") + 1) % ids.length];
        const option = question.options.find((item) => item.id === nextId);
        if (option) { announce(vi.announce.answerSelected(option.letter)); autosave.setAnswer(question.id, nextId); }
      }
      const index = OPTION_INDEX[action as keyof typeof OPTION_INDEX];
      if (index !== undefined && navigation.view === "question" && question) {
        // A configured option the current question does not have does nothing.
        const option = question.options[index];
        if (option) { announce(vi.announce.answerSelected(option.letter)); autosave.setAnswer(question.id, option.id); }
      }
    },
  });

  if (autosave.error) return <main id="main" className="flex flex-col items-start gap-4 p-6">
    <div role="alert" className="space-y-2">
      <p>Unable to save or recover answers on this device. Keep this exam open and retry saving. If recovery still fails, contact your examiner.</p>
      <p>Reason: {autosave.error.message}</p>
    </div>
    <Button onClick={() => { void autosave.retry().catch(() => {}); }}>{vi.common.retry}</Button>
    {import.meta.env.DEV && autosave.error instanceof LegacyAnswersNeedOwnership ? <div className="space-y-2">
      <p>Development recovery: {autosave.error.count} earlier answer(s) exist for this exam. Use this only if they belong to {candidate.name}. Originals will be retained.</p>
      <Button variant="secondary" disabled={!questionsQuery.isSuccess || recoveringLegacy} onClick={() => {
        setRecoveringLegacy(true);
        void autosave.recoverLegacy(questions.map((question) => ({ id: question.id, optionIds: question.options.map((option) => option.id) })))
          .catch(() => {}).finally(() => setRecoveringLegacy(false));
      }}>{recoveringLegacy ? "Recovering earlier answers…" : "Recover my earlier test answers"}</Button>
    </div> : null}
  </main>;
  if (questionsQuery.isPending || !autosave.rehydrated || submission.phase === "loading") {
    return <main id="main" className="p-6"><p role="status">{vi.common.loading}</p></main>;
  }
  if (questionsQuery.isError || !questions.length) return <main id="main" className="flex flex-col items-start gap-4 p-6">
    <p role="alert">{vi.errors.server}</p><Button onClick={() => void questionsQuery.refetch()}>{vi.common.retry}</Button>
  </main>;

  const answered = questions.filter((q) => Boolean(autosave.answers[q.id])).length;
  const requestConfirmation = () => {
    if (!canEdit()) return;
    overlayBlocked.current = true; setOptionsOpen(false); setConfirmOpen(true);
  };
  const selectSetting = (next: PlayerSetting) => {
    setOptionsOpen(false);
    if (next === "remainingTime") {
      setTimerVisible((visible) => !visible);
      announce(timerVisible ? "Remaining time hidden" : "Remaining time shown");
    } else if (next === "contrast" || next === "textSize") {
      overlayBlocked.current = true; setSetting(next);
    }
  };
  return <>
    <video ref={gesture.videoRef} muted playsInline aria-hidden className="sr-only" />
    <ExamAssessmentPlayer
      focusOnMount
      entryDescription={`Exam duration: ${attempt.durationMinutes} minutes.`}
      title={attempt.examName} candidate={candidate} questions={questions} answers={autosave.answers}
      flagged={submission.record.flags} navigation={navigation} onNavigationChange={navigate}
      interactionLocked={!canEdit()} status={network ? "Network available" : "Connection lost"}
      timer={timerVisible ? <ExamTimer remainingMs={remainingMs} /> : undefined}
      saveStatus={<SaveStatus state={autosave.saveState} />}
      inputModeIndicator={<GestureIndicator mode={gesture.mode} starting={gesture.starting} onToggle={gesture.toggle} offered={gesture.offered} />}
      onAnswerChange={(id, value) => { if (canEdit() && !overlayBlocked.current) autosave.setAnswer(id, value); }}
      onToggleFlag={(id) => { if (canEdit() && !overlayBlocked.current) submission.toggleFlag(id); }}
      optionsOpen={optionsOpen} onOptionsOpenChange={(open) => { overlayBlocked.current = open; setOptionsOpen(open); }}
      selectedSetting={setting ?? undefined} onSelectSetting={selectSetting} enabledSettings={["contrast", "textSize", "remainingTime"]}
      onGoToSubmission={requestConfirmation}
      feedback={submission.error ? <div role="alert" className="p-4">
        <p>{submission.error}</p><Button onClick={() => { void submission.retry(); }}>{vi.common.retry}</Button>
      </div> : !answeringAllowed ? <p role="status" className="p-4">Answering suspended. Saved work and the original exam deadline are retained.</p> : !canEdit() ? <p role="status" className="p-4">Saving answers and confirming submission…</p> : null}
    />
    <ExamPlayerSettings setting={setting} onClose={() => setSetting(null)} />
    <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
      <DialogContent onCloseAutoFocus={(event) => {
        event.preventDefault(); document.querySelector<HTMLButtonElement>("[data-player-options]")?.focus();
      }}>
        <DialogTitle>{vi.exam.submitConfirmTitle}</DialogTitle>
        <DialogDescription>{vi.exam.submitConfirmBody(answered, questions.length)}</DialogDescription>
        <div className="flex flex-wrap gap-3">
          <Button variant="destructive" size="xl" disabled={!canEdit()} onClick={() => {
            closeOverlays(); void submission.submit();
          }}>{vi.exam.submitConfirmYes}</Button>
          <DialogClose asChild><Button variant="secondary" size="xl">{vi.exam.submitConfirmNo}</Button></DialogClose>
        </div>
      </DialogContent>
    </Dialog>
  </>;
}

function useNetworkStatus() {
  const [online, setOnline] = useState(navigator.onLine);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener("online", update); window.addEventListener("offline", update);
    return () => { window.removeEventListener("online", update); window.removeEventListener("offline", update); };
  }, []);
  return online;
}
