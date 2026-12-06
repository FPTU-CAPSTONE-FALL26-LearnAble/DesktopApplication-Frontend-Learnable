import { LoaderCircle, ShieldCheck, TriangleAlert } from "lucide-react";
import { TestDayShell } from "../components/TestDayShell";
import { TestDayFooter, type TestDayAction } from "../components/TestDayFooter";
import { StatusBanner } from "../components/StatusBanner";
import { useTestDayIdentity, useTestDayScreen } from "../hooks/useTestDayScreen";
import { useTestDayState } from "../store/testDayStore";
import { testDayController } from "../runtime";
import { testDay } from "@/strings";
import { LogOutButton } from "./ConfirmExamRoute";
import type { ConsentState } from "../machine/types";

const t = testDay.consent;
const policyOf = <P,>(consent: ConsentState<P>) => ("policy" in consent ? consent.policy : undefined);

/**
 * What this exam records: the activity record (ActivityConsentController) and the camera recording
 * (RecordingConsentController), on one screen with one agreement. Each notice appears only when it applies and this
 * version is not yet accepted; the attempt cannot start without them. The exam service stores the two consents apart,
 * so I agree saves each in turn.
 */
export function ConsentRoute() {
  const activity = useTestDayState((s) => s.context.activity);
  const recording = useTestDayState((s) => s.context.recording);
  const identity = useTestDayIdentity();
  const consents = [activity, recording] as ConsentState<unknown>[];

  const activityPolicy = policyOf(activity);
  const recordingPolicy = policyOf(recording);
  const failure = consents.find((c) => c.status === "failed") as Extract<ConsentState<unknown>, { status: "failed" }> | undefined;
  const blocked = failure?.code ? t.errBlocked[failure.code] : undefined;
  // Nothing is shown until both notices are read, so the content never grows under the reader.
  const busy = consents.some((c) => c.status === "unchecked" || c.status === "loading") || consents.every((c) => c.status === "satisfied");
  const accepting = consents.some((c) => c.status === "accepting");
  const changed = "changed" in recording && recording.changed;
  const shown = !busy && (activityPolicy || recordingPolicy);
  const lead = activityPolicy && recordingPolicy ? t.lead.both : activityPolicy ? t.lead.activity : t.lead.recording;

  const message = blocked ?? (failure ? (failure.during === "load" ? t.errLoad : t.errAccept)
    : busy ? t.loading : accepting ? t.accepting : changed ? t.changed : t.status);

  useTestDayScreen({
    pageTitle: t.pageTitle,
    entry: `${t.title}. ${shown ? lead : message}`,
    status: message,
    repeat: shown ? `${t.title}. ${lead} ${message}` : `${t.title}. ${message}`,
    urgent: Boolean(failure),
  });

  const action: TestDayAction = blocked
    ? { label: testDay.start.seeInvigilator, onPress: () => {}, disabled: true, disabledIcon: <TriangleAlert aria-hidden data-icon="inline-start" /> }
    : failure
    ? { label: t.retry, onPress: () => void testDayController.retryConsent() }
    : !busy && !accepting
    ? { label: t.agree, onPress: () => void testDayController.acceptConsent() }
    : { label: accepting ? t.saving : t.checking, onPress: () => {}, disabled: true,
      disabledIcon: <LoaderCircle aria-hidden data-icon="inline-start" className="motion-safe:animate-spin" /> };

  return (
    <TestDayShell step="start" identity={identity}
      footer={<TestDayFooter loading={busy || accepting} secondary={<LogOutButton />} action={action} />}
    >
      <h1 className="m-0 text-3xl/snug font-semibold outline-none">{t.title}</h1>
      {shown ? <section aria-label={testDay.common.introLabel}><p className="m-0 max-w-225 text-base">{lead}</p></section> : null}
      <StatusBanner tone={failure ? "danger" : "info"}
        icon={failure ? <TriangleAlert /> : busy || accepting ? <LoaderCircle className="motion-safe:animate-spin" /> : <ShieldCheck />}>
        {message}
      </StatusBanner>
      {shown ? (
        <div className="flex max-w-225 flex-col gap-6 text-base">
          {activityPolicy ? (
            <section aria-labelledby="consent-activity">
              <h2 id="consent-activity" className="m-0 text-xl font-semibold">{t.activityTitle}</h2>
              <ul className="m-0 mt-2 flex list-disc flex-col gap-1 pl-6">
                {t.activity.map((item) => <li key={item}>{item}</li>)}
              </ul>
              <p className="m-0 mt-2">{t.kept(activityPolicy.retentionDays)}</p>
            </section>
          ) : null}
          {recordingPolicy ? (
            <section aria-labelledby="consent-recording">
              <h2 id="consent-recording" className="m-0 text-xl font-semibold">{t.recordingTitle}</h2>
              <p className="m-0 mt-2">{t.recording}</p>
              <p className="m-0 mt-2">{t.camera[recordingPolicy.cameraUnavailablePolicy]}</p>
              <p className="m-0 mt-2">{t.kept(recordingPolicy.retentionDays)}</p>
            </section>
          ) : null}
          <section aria-labelledby="consent-who">
            <h2 id="consent-who" className="m-0 text-xl font-semibold">{t.whoTitle}</h2>
            <p className="m-0 mt-2">{t.who}</p>
          </section>
          <p className="m-0">{t.decline}</p>
        </div>
      ) : null}
    </TestDayShell>
  );
}
