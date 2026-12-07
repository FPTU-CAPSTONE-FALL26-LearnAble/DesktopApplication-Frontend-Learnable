import type { ReactNode } from "react";
import { entryMessage } from "../entryMessage";
import { Clock, LoaderCircle, ShieldCheck, TriangleAlert } from "lucide-react";
import { Card, CardDescription, CardHeader, CardTitle } from "@/shared/ui/primitives/card";
import { TestDayShell } from "../components/TestDayShell";
import { TestDayFooter, type TestDayAction } from "../components/TestDayFooter";
import { StatusBanner } from "../components/StatusBanner";
import { useTestDayCamera, useTestDayIdentity, useTestDayScreen } from "../hooks/useTestDayScreen";
import { useTestDayState } from "../store/testDayStore";
import { testDayController } from "../runtime";
import { examLabel as labelOf, formatTime } from "../format";
import { testDay } from "@/strings";
import { startRefusalOutcome } from "@shared/domain/start-refusal";

const t = testDay.start;

/**
 * Waiting, automatic admission and explicit connection recovery; never a Start gate.
 * When admission waits for the exam-rules review, the composition supplies that review (`review`) and how the
 * primary action reaches it (`onReview`); both live inside this screen, above the footer.
 */
export function StartExamRoute({ review, onReview }: { review?: ReactNode; onReview?: () => void } = {}) {
  const { step, context } = useTestDayState((s) => s);
  const identity = useTestDayIdentity();
  const camera = useTestDayCamera();
  const failed = step === "startError";
  const reviewing = failed && context.error === "review";
  const opening = step === "ready" || step === "starting";
  const refusal = failed || step === "waitOpen" ? context.startRefusal ?? null : null;
  const outcome = refusal ? startRefusalOutcome(refusal) : null;
  // A closed entry window or a misconfigured exam is not changed by trying again, so no retry is offered for them.
  const final = refusal === "ENTRY_WINDOW_CLOSED" || outcome === "exam-problem";
  // A recording-consent refusal only reaches this screen when consent is on file yet the start is still refused.
  const title = reviewing ? t.titleReview : outcome === "invigilator" || outcome === "recording-consent" ? t.titleInvigilator : outcome === "exam-problem" ? t.titleExamProblem
    : failed ? t.titleError : opening ? t.titleOpening : t.titleWaiting;
  // The ordinary waiting and opening states have this screen's own words: the exam service's would repeat the heading.
  const ordinary = context.entryStatus?.state === "WaitingForOpen" || context.entryStatus?.state === "ReadyToStart";
  const message = reviewing ? t.review : refusal ? t.refused[refusal] : failed ? t.errStart
    : (ordinary ? null : entryMessage(context.entryStatus, context.enrollment?.shiftStart)) ?? (opening ? t.msg30 : t.msg29);
  const enrollment = context.enrollment;
  const exam = enrollment ? labelOf(enrollment) : "";
  const lead = t.lead(exam);
  const input = context.deviceResult?.cameraOk && context.deviceResult.gestureAvailable
    ? t.inputGestures : t.inputKeyboard;
  // The rules review is the expected way in, so it is announced like any other step, never as an urgent failure.
  const alarming = (failed && !reviewing) || Boolean(refusal);

  useTestDayScreen({
    pageTitle: t.pageTitle,
    entry: title + ". " + message,
    status: message,
    repeat: title + ". " + message,
    urgent: alarming,
    // The heading and message change in place (waiting → opening), so the change is said. Keyed by state, not
    // wording: a poll that only rewords the same state stays silent.
    announceChanges: true,
    announceWhenChanged: [step, refusal ?? "", context.error ?? ""].join("|"),
  });

  const action: TestDayAction = reviewing
    ? { label: t.reviewAction, onPress: () => onReview?.(), disabled: !onReview || !review }
    : failed && final
    ? { label: t.seeInvigilator, onPress: () => {}, disabled: true, disabledIcon: <TriangleAlert aria-hidden data-icon="inline-start" /> }
    : failed
    ? { label: refusal ? t.retryRefused : t.retry, onPress: () => void testDayController.retryStart() }
    : { label: opening ? t.starting : t.waiting, onPress: () => {}, disabled: true,
      disabledIcon: opening ? <LoaderCircle aria-hidden data-icon="inline-start" className="motion-safe:animate-spin" /> : <Clock aria-hidden data-icon="inline-start" /> };

  return (
    <TestDayShell step="start" identity={identity} camera={camera}
      footer={<TestDayFooter loading={opening} action={action} />}
    >
      <h1 className="m-0 text-3xl/snug font-semibold outline-none">{title}</h1>
      {exam ? <section aria-label={testDay.common.introLabel}><p className="m-0 max-w-225 text-base">{lead}</p></section> : null}
      <StatusBanner tone={alarming ? "danger" : "info"}
        icon={alarming ? <TriangleAlert /> : reviewing ? <ShieldCheck />
          : opening ? <LoaderCircle aria-hidden className="motion-safe:animate-spin" /> : <Clock />}>
        {message}
      </StatusBanner>
      <div className="m-0 grid w-full grid-cols-[repeat(auto-fit,minmax(12.5em,1fr))] gap-[0.75em] text-base">
        {enrollment ? <>
          <Tile label={t.scheduledStart} value={formatTime(enrollment.shiftStart)} />
          <Tile label={t.scheduledEnd} value={formatTime(enrollment.shiftEnd)} />
        </> : null}
        <Tile label={t.input} value={input} />
      </div>
      {reviewing ? review : null}
    </TestDayShell>
  );
}

function Tile({ label, value }: { label: string; value: string }) {
  return (
    <Card size="sm" data-readable className="border-2 border-input-border ring-0">
      <CardHeader className="gap-2">
        <CardDescription className="text-base">{label}</CardDescription>
        <CardTitle className="text-xl font-semibold group-data-[size=sm]/card:text-xl">{value}</CardTitle>
      </CardHeader>
    </Card>
  );
}
