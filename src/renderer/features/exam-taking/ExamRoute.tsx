import { useMemo, type ReactNode } from "react";
import { useParams } from "react-router";
import type { PlayerAttempt } from "@shared/domain/exam";
import type { AttemptSnapshot } from "@shared/domain/attempt";
import type { Admission, LockdownState } from "@shared/contracts/lockdown";
import type { DeviceResult } from "@shared/domain/devices";
import { userShortcutBindings } from "@/lib/keymap/userShortcuts";
import type { UserShortcut } from "@shared/contracts/userShortcuts";
import { Button } from "@/shared/ui/primitives/button";
import type { ExamInfoProps } from "@/shared/ui/patterns/exam/ExamInfo";
import { examPlayer } from "@/strings";
import { effectiveDeadline, unsupportedQuestionTypes } from "./session/attemptSnapshot";
import { saveStatusText } from "./session/gates";
import { useAttemptSnapshot } from "./session/useAttemptSnapshot";
import { useActivePlayer, type ActivePlayerInput } from "./session/useActivePlayer";
import { useLoadingCue } from "./session/useActionCues";
import { ExamAssessmentPlayer } from "./player/ExamAssessmentPlayer";
import { adaptExamQuestions } from "./player/adapt";
import { CameraRecordingBanner } from "./player/CameraRecordingBanner";
import { ProblemDialog, SubmitConfirmDialog } from "./player/AttemptDialogs";
import { ReceiptDetails, SubmissionReceipt, SubmittedScreen, type SubmissionSummary } from "./player/SubmissionReceipt";
import { GestureIndicator } from "./gestures/GestureIndicator";
import { GestureCamera } from "./gestures/GestureCamera";
import { chooseOptionById } from "./gestures/actions";
import { PresenceNotice } from "./presence/PresenceNotice";
import { QuestionAudioControls, ScenarioAudioControl, questionAudioActions, useQuestionAudio } from "./player/QuestionAudio";
import { usePlantUmlRenderer } from "./player/plantUmlPreview";
import { ReadQuestionsAloudSetting } from "./player/ReadQuestionsAloudSetting";
import { answerState } from "@/shared/ui/patterns/exam/assessment-player-types";
import { useAttemptShortcuts } from "./shortcuts/useAttemptShortcuts";
import { useControlsKey } from "./shortcuts/useControlsKey";
import { useGestureKey } from "./shortcuts/useGestureKey";
import { useSubmitKey } from "./shortcuts/useSubmitKey";
import { useSummaryKey, useTimeLeftKey } from "./player/useScreenKeys";
import { briefingSummary, reviewSummary } from "./player/screenSummary";
import { GESTURE_KEY_CHORD, playerControls } from "./shortcuts/playerControls";
import { playerRulesFor } from "./question-types/player";
import { rulesFor } from "./question-types/rules";

interface AttemptRouteProps {
  admission?: Admission;
  knownAttempt?: PlayerAttempt;
  candidateId?: string;
  /** The student code shown in the header (e.g. SE1234). `candidateId` stays the internal id that scopes saved work. */
  candidateCode?: string;
  candidateName?: string;
  authoritativeDeadline?: number;
  answeringAllowed?: boolean;
  exam?: ExamInfoProps;
  room?: string;
  seat?: string;
  /** The device check's result: gesture settings, and whether the camera and gesture input can be used. */
  deviceResult?: DeviceResult | null;
  /** The signed-in student's own keyboard shortcuts, set on the web. */
  shortcuts?: readonly UserShortcut[];
  /**
   * The lockdown's view of the exam service. When it reports an outage, the app's connectivity banner already speaks,
   * so this screen stays quiet about the same outage (one spoken message per outage).
   */
  connectivity?: LockdownState["connectivity"];
  /** The next step once the submission is confirmed (and, under a lockdown, released): the room's check-out. */
  afterSubmission?: ReactNode;
}

/** Guarded live player for a backend attempt. App composition supplies identity and the exam-day handoff. */
export function ExamRoute({ answeringAllowed = true, deviceResult = null, ...props }: AttemptRouteProps) {
  const { attemptId } = useParams<"attemptId">();
  const loaded = useAttemptSnapshot({
    attemptId, candidateId: props.candidateId, knownAttempt: props.knownAttempt, authoritativeDeadline: props.authoritativeDeadline,
  });

  useLoadingCue(loaded.status);

  if (loaded.status === "error") return <main id="main" className="p-6">
    <p role="alert">{examPlayer.attemptLoadFailed}</p>
    <Button onClick={loaded.retry}>{examPlayer.retryLoad}</Button>
  </main>;
  if (loaded.status === "loading") return <main id="main" className="p-6"><p role="status">{examPlayer.attemptLoading}</p></main>;

  const { snapshot, candidateId } = loaded;
  const title = props.knownAttempt?.examName ?? "Unknown";
  const summary: SubmissionSummary = {
    studentName: props.candidateName,
    studentCode: props.candidateCode,
    examName: props.exam?.name ?? title,
    subjectCode: props.exam?.id,
    room: props.room,
    seat: props.seat,
  };
  const unsupported = unsupportedQuestionTypes(snapshot);
  if (unsupported.length || snapshot.status === "Cancelled") {
    return <ClosedAttempt admission={props.admission} snapshot={snapshot} summary={summary} unsupported={unsupported} authoritativeDeadline={props.authoritativeDeadline}
      afterSubmission={props.afterSubmission} />;
  }
  // An active attempt shows only the exam: time, save state and problems live inside the player.
  return <ActiveAttempt key={JSON.stringify([candidateId, snapshot.attemptId])} {...props} snapshot={snapshot} candidateId={candidateId}
    title={title} summary={summary} answeringAllowed={answeringAllowed} deviceResult={deviceResult} />;
}

/** A cancelled attempt, or a paper the player cannot answer. Editing is closed. */
function ClosedAttempt({ admission, snapshot, summary, unsupported, authoritativeDeadline, afterSubmission }: {
  admission?: Admission; snapshot: AttemptSnapshot; summary?: SubmissionSummary; unsupported: string[]; authoritativeDeadline?: number; afterSubmission?: ReactNode;
}) {
  if (admission && snapshot.receipt) return <SubmittedScreen admission={admission} receipt={snapshot.receipt} summary={summary} next={afterSubmission} />;
  const message = snapshot.status === "Submitted" ? admission ? examPlayer.checkingSubmission : examPlayer.attemptSubmitted
    : snapshot.status === "Cancelled" ? examPlayer.attemptCancelled
    : examPlayer.unsupportedPaper(unsupported);
  const deadlineAt = effectiveDeadline(snapshot.deadlineAt, authoritativeDeadline);
  return <main id="main" className="space-y-4 p-6">
    <p role={snapshot.status === "Active" ? "alert" : "status"}>{message}</p>
    {/* Internal identifiers are for development only; students never need them. */}
    {import.meta.env.DEV ? <dl>
      <dt>{examPlayer.attemptLabel}</dt><dd>{snapshot.attemptId}</dd>
      <dt>{examPlayer.deadlineLabel}</dt><dd><time dateTime={deadlineAt}>{deadlineAt}</time></dd>
    </dl> : null}
    {snapshot.receipt && !admission ? <ReceiptDetails receipt={snapshot.receipt} summary={summary} /> : null}
  </main>;
}

function ActiveAttempt({ admission, candidateCode, candidateName, exam, summary, afterSubmission, shortcuts = NO_SHORTCUTS, ...input }: Omit<AttemptRouteProps, "knownAttempt"> & ActivePlayerInput & { summary?: SubmissionSummary }) {
  const player = useActivePlayer(input);
  const { gesture, essays } = player;
  // Diagram preview for PlantUML essays; undefined (code only, no preview) when main has no PlantUML server.
  const renderPlantUml = usePlantUmlRenderer();
  // The student's own shortcuts win: a Ctrl+Right or Ctrl+Left of theirs is not also a move between questions.
  const questionKeysTaken = useMemo(() => {
    const taken = (code: string) => userShortcutBindings(shortcuts)
      .some(({ chord }) => chord.code === code && chord.ctrl && !chord.alt && !chord.shift && !chord.meta);
    return { next: taken("ArrowRight"), previous: taken("ArrowLeft") };
  }, [shortcuts]);
  const audio = useQuestionAudio(
    input.snapshot,
    !player.submitted && player.navigation.view === "question" ? player.navigation.questionId : null,
    undefined,
    // Ctrl+Enter chooses the option being read; like the other answering keys, only while answering is open.
    optionId => { if (!player.actionsBlocked && !player.confirmOpen) chooseOptionById(player.actionTarget, optionId); },
    {
      answered: questionId => answerState(essays.answers[questionId]),
      // Ctrl+Right / Ctrl+Left open the next or previous question, when the Next and Previous gestures could.
      openQuestion: questionId => player.setNavigation({ ...player.navigation, questionId, view: "question" }),
      movingBlocked: player.actionsBlocked || player.confirmOpen,
      keysTaken: questionKeysTaken,
    },
  );
  useAttemptShortcuts({ shortcuts, enabled: !player.submitted, blocked: player.actionsBlocked || player.confirmOpen, target: player.actionTarget, audio });
  // F1 shows or hides Options → Keyboard and gestures; not over the submit confirmation, which needs its own answer.
  useControlsKey({
    enabled: !player.submitted && !player.confirmOpen,
    onPress: () => {
      const showing = player.optionsOpen && player.optionsView === "controls";
      player.setOptionsView(showing ? "menu" : "controls");
      player.setOptionsOpen(!showing);
    },
  });
  // Alt+G switches gesture input on or off (UC-13: back to gestures after a keyboard fallback). Not while the camera is
  // starting, over the submit confirmation, or where the student bound Alt+G to something of their own.
  const gesturesUsable = Boolean(input.deviceResult?.cameraOk && input.deviceResult.gestureAvailable);
  const gestureKeyBoundByStudent = useMemo(
    () => userShortcutBindings(shortcuts).some(({ chord }) => chord.code === GESTURE_KEY_CHORD.code && chord.alt && !chord.ctrl && !chord.shift && !chord.meta),
    [shortcuts],
  );
  const gestureShortcutActive = gesture.offered && gesturesUsable && !gestureKeyBoundByStudent;
  useGestureKey({
    enabled: !player.submitted && !player.confirmOpen && gestureShortcutActive && !gesture.starting,
    onPress: gesture.toggle,
  });
  const canConfirmSubmit = input.answeringAllowed && !player.timeUp;
  // Ctrl+Shift+Enter opens the submit confirmation from any view; pressing it again while open submits the attempt.
  useSubmitKey({
    enabled: !player.submitted && (player.confirmOpen ? canConfirmSubmit : Boolean(player.openSubmitConfirm) && !player.actionsBlocked),
    onPress: () => {
      if (player.confirmOpen) {
        player.setConfirmOpen(false);
        player.confirmSubmit();
      } else {
        player.openSubmitConfirm?.();
      }
    },
  });
  const answeredCount = useMemo(
    () => player.questions.filter(q => answerState(essays.answers[q.id])).length,
    [player.questions, essays.answers],
  );
  // The briefing counts questions by the kind the player shows ("Multiple choice"); a paper the player refuses shows
  // its own error, so nothing is counted.
  const questionTitles = useMemo(() => {
    try { return adaptExamQuestions(player.questions).map(q => q.title); } catch { return []; }
  }, [player.questions]);
  // Ctrl+5 on the briefing and on Review, where no question owns it; Ctrl+T anywhere until the attempt is submitted.
  const view = player.navigation.view;
  useSummaryKey({
    enabled: !player.submitted && !player.confirmOpen && view !== "question",
    summary: () => view === "review"
      ? reviewSummary({
          answered: player.questions.map(q => answerState(essays.answers[q.id])),
          flagged: player.questions.map(q => player.flagged.includes(q.id)),
          remainingMs: player.remainingMs,
        })
      : briefingSummary({ title: input.title, questionTitles, remainingMs: player.remainingMs }),
  });
  useTimeLeftKey({ enabled: !player.submitted, remainingMs: () => player.remainingMs });
  const hasChoiceQuestions = input.snapshot.questions.some(q => rulesFor(q).choosesOptions);
  const controls = useMemo(() => playerControls({
    shortcuts, gestures: gesture.settings, gestureMode: gesture.mode,
    gesturesUsable, choiceQuestions: hasChoiceQuestions,
  }), [shortcuts, gesture.settings, gesture.mode, gesturesUsable, hasChoiceQuestions]);

  if (player.submitted) return <SubmissionReceipt admission={admission} snapshot={input.snapshot} submission={player.submissionState} summary={summary}
    storageError={player.storageError} onRetryStorage={player.retryStorage} afterSubmission={afterSubmission} />;

  const scenario = input.snapshot.scenario && (input.snapshot.scenario.content?.trim() || input.snapshot.scenario.instructions?.trim())
    ? {
        content: input.snapshot.scenario.content,
        instructions: input.snapshot.scenario.instructions,
        audio: audio.scenarioAudio ? <ScenarioAudioControl player={audio} /> : undefined,
      }
    : null;

  // Dock the webcam preview inside the right sidebar whenever the sidebar stays mounted for the whole attempt
  // (papers without coding questions). Papers with coding questions switch to the bottom strip, so keep the
  // camera floating there to avoid unmounting the <video> node MediaPipe reads from.
  const dockCamera = !player.questions.some(q => playerRulesFor(q).typed === "code");
  const cameraNode = <GestureCamera videoRef={gesture.videoRef} status={gesture.status} debug={gesture.debug}
    settings={gesture.settings} cameraOn={gesture.mode === "gesture"} docked={dockCamera} />;

  return <>
    <CameraRecordingBanner notice={player.cameraNotice} />
    <PresenceNotice state={player.presence} />
    {dockCamera ? null : cameraNode}
    <ExamAssessmentPlayer focusOnMount entryDescription={player.entryDescription} title={input.title}
      candidate={{ id: candidateCode ?? "", name: candidateName ?? "" }}
      questions={player.questions} answers={essays.answers} flagged={player.flagged} interactionLocked={!player.canEdit}
      scenario={scenario}
      sidebarFooter={dockCamera ? cameraNode : undefined}
      questionActions={questionAudioActions(audio)}
      navigation={player.navigation} onNavigationChange={player.setNavigation}
      optionsOpen={player.optionsOpen} onOptionsOpenChange={player.setOptionsOpen}
      optionsView={player.optionsView} onOptionsViewChange={player.setOptionsView}
      controls={controls} controlsShortcut={examPlayer.controls.openKey}
      optionsHostSettings={hasChoiceQuestions ? <ReadQuestionsAloudSetting /> : undefined}
      inputModeIndicator={
        <GestureIndicator
          mode={gesture.mode}
          starting={gesture.starting}
          onToggle={gesture.toggle}
          offered={gesture.offered}
          shortcut={gestureShortcutActive ? examPlayer.gestureToggle.shortcut : undefined}
          notice={gesture.fallbackNotice}
          onDismissNotice={gesture.dismissFallbackNotice}
        />
      }
      timeLimit={player.timeLimit} exam={exam}
      selectedSetting={player.timerVisible ? undefined : "remainingTime"} onSelectSetting={player.selectSetting} {...player.playerView}
      // The save state sits under the student code, in place of the player's default "Connected".
      status={<>
        {saveStatusText(player.opened, player.answersStatus)}
        {/* Going offline is said once, politely, without cutting off what the student is hearing; not when the app's
            connectivity banner is already saying it. */}
        <span role="status" className="sr-only">{player.offline && !player.lockdownReportsOutage ? examPlayer.offlineNotice : ""}</span>
      </>}
      feedback={audio.question || essays.countLine ? <>
        <QuestionAudioControls player={audio} />
        {essays.countLine ? <p className="text-right text-base tabular-nums text-muted-foreground">{essays.countLine}</p> : null}
      </> : undefined}
      onGoToSubmission={player.goToSubmission}
      onAnswerChange={player.select} onSelectionChange={player.setSelection} onClearAnswer={player.clear}
      onCodeChange={player.setCode} onTextChange={essays.change}
      onRunCode={player.runCode} onRenderPlantUml={renderPlantUml} onToggleFlag={player.toggleFlag} />
    <ProblemDialog problem={player.confirmOpen ? null : player.problem} />
    <SubmitConfirmDialog open={player.confirmOpen} onOpenChange={player.setConfirmOpen} canConfirm={canConfirmSubmit}
      answeredCount={answeredCount} totalCount={player.questions.length} onConfirm={player.confirmSubmit} />
  </>;
}

const NO_SHORTCUTS: readonly UserShortcut[] = [];
