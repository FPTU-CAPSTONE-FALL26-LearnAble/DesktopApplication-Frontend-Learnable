import { useParams } from "react-router";
import type { PlayerAttempt } from "@shared/domain/exam";
import type { AttemptSnapshot } from "@shared/domain/attempt";
import type { Admission, LockdownState } from "@shared/contracts/lockdown";
import type { DeviceResult } from "@shared/domain/devices";
import { Button } from "@/shared/ui/primitives/button";
import type { ExamInfoProps } from "@/shared/ui/patterns/exam/ExamInfo";
import { examPlayerStrings } from "./strings";
import { effectiveDeadline, unsupportedQuestionTypes } from "./session/attemptSnapshot";
import { saveStatusText } from "./session/gates";
import { useAttemptSnapshot } from "./session/useAttemptSnapshot";
import { useActivePlayer, type ActivePlayerInput } from "./session/useActivePlayer";
import { ExamAssessmentPlayer } from "./player/ExamAssessmentPlayer";
import { ProblemDialog, SubmitConfirmDialog } from "./player/AttemptDialogs";
import { ReceiptDetails, ReleaseAfterReceipt, SubmissionReceipt } from "./player/SubmissionReceipt";
import { GestureIndicator } from "./gestures/GestureIndicator";
import { GestureCamera } from "./gestures/GestureCamera";
import { QuestionAudioControls, useQuestionAudio } from "./player/QuestionAudio";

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

/** Guarded live player for a backend attempt. App composition supplies identity and the exam-day handoff. */
export function ExamRoute({ answeringAllowed = true, deviceResult = null, ...props }: AttemptRouteProps) {
  const { attemptId } = useParams<"attemptId">();
  const loaded = useAttemptSnapshot({
    attemptId, candidateId: props.candidateId, knownAttempt: props.knownAttempt, authoritativeDeadline: props.authoritativeDeadline,
  });

  if (loaded.status === "error") return <main id="main" className="p-6">
    <p role="alert">{examPlayerStrings.attemptLoadFailed}</p>
    <Button onClick={loaded.retry}>{examPlayerStrings.retryLoad}</Button>
  </main>;
  if (loaded.status === "loading") return <main id="main" className="p-6"><p role="status">{examPlayerStrings.attemptLoading}</p></main>;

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
  const message = snapshot.status === "Submitted" ? admission ? examPlayerStrings.checkingSubmission : examPlayerStrings.attemptSubmitted
    : snapshot.status === "Cancelled" ? examPlayerStrings.attemptCancelled
    : examPlayerStrings.unsupportedPaper(unsupported);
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

function ActiveAttempt({ admission, candidateName, exam, ...input }: Omit<AttemptRouteProps, "knownAttempt"> & ActivePlayerInput) {
  const player = useActivePlayer(input);
  const { gesture, essays } = player;
  const audio = useQuestionAudio(input.snapshot, !player.submitted && player.navigation.view === "question" ? player.navigation.questionId : null);

  if (player.submitted) return <SubmissionReceipt admission={admission} snapshot={input.snapshot} submission={player.submissionState}
    storageError={player.storageError} onRetryStorage={player.retryStorage} />;

  return <>
    <GestureCamera videoRef={gesture.videoRef} debug={gesture.debug} settings={gesture.settings} cameraOn={gesture.mode === "gesture"} />
    <ExamAssessmentPlayer focusOnMount entryDescription={player.entryDescription} title={input.title}
      candidate={{ id: input.candidateId, name: candidateName ?? input.candidateId }}
      questions={player.questions} answers={essays.answers} flagged={[]} interactionLocked={!player.canEdit}
      navigation={player.navigation} onNavigationChange={player.setNavigation}
      optionsOpen={player.optionsOpen} onOptionsOpenChange={player.setOptionsOpen}
      inputModeIndicator={<GestureIndicator mode={gesture.mode} starting={gesture.starting} onToggle={gesture.toggle} offered={gesture.offered} />}
      timeLimit={player.timeLimit} exam={exam}
      selectedSetting={player.timerVisible ? undefined : "remainingTime"} onSelectSetting={player.selectSetting} {...player.playerView}
      saveStatus={<>
        <span className="text-base text-muted-foreground">{saveStatusText(player.opened, player.answersStatus)}</span>
        {/* Going offline is said once, politely, without cutting off what the student is hearing; not when the app's
            connectivity banner is already saying it. */}
        <span role="status" className="sr-only">{player.offline && !player.lockdownReportsOutage ? examPlayerStrings.offlineNotice : ""}</span>
      </>}
      feedback={audio.question || essays.countLine ? <>
        <QuestionAudioControls player={audio} />
        {essays.countLine ? <p className="text-right text-base tabular-nums text-muted-foreground">{essays.countLine}</p> : null}
      </> : undefined}
      onGoToSubmission={player.goToSubmission}
      onAnswerChange={player.select} onSelectionChange={player.setSelection} onClearAnswer={player.clear}
      onCodeChange={player.setCode} onTextChange={essays.change}
      onRunCode={player.runCode} onToggleFlag={() => {}} />
    <ProblemDialog problem={player.confirmOpen ? null : player.problem} />
    <SubmitConfirmDialog open={player.confirmOpen} onOpenChange={player.setConfirmOpen} canConfirm={input.answeringAllowed && !player.timeUp}
      onConfirm={player.confirmSubmit} />
  </>;
}
