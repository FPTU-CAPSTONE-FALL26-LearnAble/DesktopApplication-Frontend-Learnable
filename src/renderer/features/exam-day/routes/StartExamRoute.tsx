import { Clock, LoaderCircle, TriangleAlert } from "lucide-react";
import { TestDayShell } from "../components/TestDayShell";
import { TestDayFooter } from "../components/TestDayFooter";
import { StatusBanner } from "../components/StatusBanner";
import { useTestDayCamera, useTestDayIdentity, useTestDayScreen } from "../hooks/useTestDayScreen";
import { useTestDayState } from "../store/testDayStore";
import { testDayController } from "../runtime";
import { formatTime } from "../format";
import { testDay } from "../strings";
import { startRefusalOutcome } from "@shared/domain/start-refusal";

const t = testDay.start;

/** Waiting, automatic admission and explicit connection recovery; never a Start gate. */
export function StartExamRoute() {
  const { step, context } = useTestDayState((s) => s);
  const identity = useTestDayIdentity();
  const camera = useTestDayCamera();
  const failed = step === "startError";
  const opening = step === "ready" || step === "starting";
  const refusal = failed || step === "waitOpen" ? context.startRefusal ?? null : null;
  const outcome = refusal ? startRefusalOutcome(refusal) : null;
  // A closed entry window or a misconfigured exam is not changed by trying again, so no retry is offered for them.
  const final = refusal === "ENTRY_WINDOW_CLOSED" || outcome === "exam-problem";
  const title = outcome === "invigilator" ? t.titleInvigilator : outcome === "exam-problem" ? t.titleExamProblem
    : failed ? t.titleError : opening ? t.titleOpening : t.titleWaiting;
  const message = refusal ? t.refused[refusal] : failed ? t.errStart : context.entryStatus?.announcementText ?? (opening ? t.msg30 : t.msg29);
  const enrollment = context.enrollment;
  const examLabel = enrollment ? enrollment.examName + " · " + enrollment.subjectCode : "";
  const input = context.deviceResult?.cameraOk && context.deviceResult.gestureAvailable
    ? t.inputGestures : t.inputKeyboard;

  useTestDayScreen({
    pageTitle: t.pageTitle,
    entry: title + ". " + message,
    status: message,
    repeat: title + ". " + message,
    urgent: failed || Boolean(refusal),
  });

  return (
    <TestDayShell step="start" identity={identity} camera={camera}
      footer={<TestDayFooter loading={opening} action={failed && final
        ? { label: t.seeInvigilator, onPress: () => {}, disabled: true, disabledIcon: <TriangleAlert aria-hidden /> }
        : failed
        ? { label: refusal ? t.retryRefused : t.retry, onPress: () => void testDayController.retryStart() }
        : { label: opening ? t.starting : t.waiting, onPress: () => {}, disabled: true,
          disabledIcon: opening ? <LoaderCircle aria-hidden className="motion-safe:animate-spin" /> : <Clock aria-hidden /> }
      } />}
    >
      <h1 className="m-0 text-3xl/snug font-semibold outline-none">{title}</h1>
      <p className="m-0 max-w-225 text-base">{t.lead(examLabel)}</p>
      <StatusBanner tone={failed ? "danger" : "info"}
        icon={failed ? <TriangleAlert /> : opening ? <LoaderCircle aria-hidden className="motion-safe:animate-spin" /> : <Clock />}>
        {message}
      </StatusBanner>
      <dl className="m-0 grid max-w-[62.5em] grid-cols-[repeat(auto-fit,minmax(12.5em,1fr))] gap-[0.75em] text-base">
        {enrollment ? <>
          <Tile label={t.scheduledStart} value={formatTime(enrollment.shiftStart)} />
          <Tile label={t.scheduledEnd} value={formatTime(enrollment.shiftEnd)} />
        </> : null}
        <Tile label={t.input} value={input} />
      </dl>
    </TestDayShell>
  );
}

function Tile({ label, value }: { label: string; value: string }) {
  return <div className="flex flex-col gap-2 rounded-xl border border-border bg-card p-5 text-card-foreground">
    <dt className="m-0 text-sm text-muted-foreground">{label}</dt>
    <dd className="m-0 text-xl font-semibold">{value}</dd>
  </div>;
}
