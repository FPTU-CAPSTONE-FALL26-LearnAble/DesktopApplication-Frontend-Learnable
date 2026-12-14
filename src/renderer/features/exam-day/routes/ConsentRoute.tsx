import { Info, LoaderCircle, Monitor, ShieldCheck, TriangleAlert, Users, Video } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/ui/primitives/card";
import { cn } from "@/shared/ui/cn";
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
  const showBanner = Boolean(failure) || busy || accepting || changed;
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
      {showBanner ? (
        <StatusBanner tone={failure ? "danger" : "info"}
          icon={failure ? <TriangleAlert /> : busy || accepting ? <LoaderCircle className="motion-safe:animate-spin" /> : <ShieldCheck />}>
          {message}
        </StatusBanner>
      ) : null}
      {shown ? (
        <div className="mt-2 flex w-full flex-col gap-4 text-base">
          <div className={cn("grid gap-4", activityPolicy && recordingPolicy ? "lg:grid-cols-2" : "grid-cols-1")}>
            {activityPolicy ? (
              <section aria-labelledby="consent-activity" className="flex">
                <Card size="sm" className="w-full border-2 border-input-border text-base ring-0">
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2.5">
                      <Monitor aria-hidden className="size-[1.25em] shrink-0 text-primary" />
                      <h2 id="consent-activity" className="m-0 text-xl/snug font-semibold">{t.activityTitle}</h2>
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="flex-1 justify-between gap-4">
                    <ul className="m-0 flex list-disc flex-col gap-1.5 pl-5">
                      {t.activity.map((item) => <li key={item}>{item}</li>)}
                    </ul>
                    <p className="m-0 border-t border-border pt-3 text-base text-muted-foreground">
                      {t.kept(activityPolicy.retentionDays)}
                    </p>
                  </CardContent>
                </Card>
              </section>
            ) : null}
            {recordingPolicy ? (
              <section aria-labelledby="consent-recording" className="flex">
                <Card size="sm" className="w-full border-2 border-input-border text-base ring-0">
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2.5">
                      <Video aria-hidden className="size-[1.25em] shrink-0 text-primary" />
                      <h2 id="consent-recording" className="m-0 text-xl/snug font-semibold">{t.recordingTitle}</h2>
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="flex-1 justify-between gap-4">
                    <div className="flex flex-col gap-2">
                      <p className="m-0">{t.recording}</p>
                      <p className="m-0">{t.camera[recordingPolicy.cameraUnavailablePolicy]}</p>
                    </div>
                    <p className="m-0 border-t border-border pt-3 text-base text-muted-foreground">
                      {t.kept(recordingPolicy.retentionDays)}
                    </p>
                  </CardContent>
                </Card>
              </section>
            ) : null}
          </div>
          <section aria-labelledby="consent-who">
            <Card size="sm" className="border-2 border-input-border text-base ring-0">
              <CardContent className="flex-row flex-wrap items-center gap-x-3 gap-y-1">
                <Users aria-hidden className="size-[1.25em] shrink-0 text-primary" />
                <h2 id="consent-who" className="m-0 text-base font-semibold">{t.whoTitle}</h2>
                <p className="m-0 text-muted-foreground">{t.who}</p>
              </CardContent>
            </Card>
          </section>
          <p className="m-0 flex items-center justify-center gap-2 text-center text-base text-muted-foreground">
            <Info aria-hidden className="size-[1.15em] shrink-0" />
            <span>{t.decline}</span>
          </p>
        </div>
      ) : null}
    </TestDayShell>
  );
}
