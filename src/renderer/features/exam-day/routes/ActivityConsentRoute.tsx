import { LoaderCircle, ShieldCheck, TriangleAlert } from "lucide-react";
import { TestDayShell } from "../components/TestDayShell";
import { TestDayFooter, type TestDayAction } from "../components/TestDayFooter";
import { StatusBanner } from "../components/StatusBanner";
import { useTestDayIdentity, useTestDayScreen } from "../hooks/useTestDayScreen";
import { useTestDayState } from "../store/testDayStore";
import { testDayController } from "../runtime";
import { testDay } from "../strings";
import { LogOutButton } from "./ConfirmExamRoute";

const t = testDay.consent;

/**
 * Exam activity record consent (backend ActivityConsentController).
 * Shown after the device check when the exam service logs exam activity and this policy version is not yet accepted;
 * the attempt cannot start without it. The primary action is the agreement itself (one press per step).
 */
export function ActivityConsentRoute() {
  const activity = useTestDayState((s) => s.context.activity);
  const identity = useTestDayIdentity();
  const policy = "policy" in activity ? activity.policy : undefined;
  const failed = activity.status === "failed";
  const blocked = failed && activity.code ? t.errBlocked[activity.code] : undefined;
  const busy = activity.status === "unchecked" || activity.status === "loading" || activity.status === "satisfied";

  const message = blocked ?? (failed ? (activity.during === "load" ? t.errLoad : t.errAccept)
    : busy ? t.loading : activity.status === "accepting" ? t.accepting : t.status);

  useTestDayScreen({
    pageTitle: t.pageTitle,
    entry: `${t.title}. ${policy ? t.lead : message}`,
    status: message,
    repeat: policy ? `${t.title}. ${t.lead} ${message}` : `${t.title}. ${message}`,
    urgent: failed,
  });

  const action: TestDayAction = blocked
    ? { label: testDay.start.seeInvigilator, onPress: () => {}, disabled: true, disabledIcon: <TriangleAlert aria-hidden /> }
    : failed
    ? { label: t.retry, onPress: () => void testDayController.retryActivityPolicy() }
    : activity.status === "required"
    ? { label: t.agree, onPress: () => void testDayController.acceptActivityConsent() }
    : { label: activity.status === "accepting" ? t.saving : t.checking, onPress: () => {}, disabled: true,
      disabledIcon: <LoaderCircle aria-hidden className="motion-safe:animate-spin" /> };

  return (
    <TestDayShell step="start" identity={identity}
      footer={<TestDayFooter loading={busy || activity.status === "accepting"} secondary={<LogOutButton />} action={action} />}
    >
      <h1 className="m-0 text-3xl/snug font-semibold outline-none">{t.title}</h1>
      {policy ? <section aria-label={testDay.common.introLabel}><p className="m-0 max-w-225 text-base">{t.lead}</p></section> : null}
      <StatusBanner tone={failed ? "danger" : "info"}
        icon={failed ? <TriangleAlert /> : busy || activity.status === "accepting"
          ? <LoaderCircle className="motion-safe:animate-spin" /> : <ShieldCheck />}>
        {message}
      </StatusBanner>
      {policy ? (
        <div className="flex max-w-225 flex-col gap-4 text-base">
          <section aria-labelledby="activity-recorded">
            <h2 id="activity-recorded" className="m-0 text-xl font-semibold">{t.recordedTitle}</h2>
            <ul className="m-0 mt-2 list-disc space-y-1 pl-6">
              {t.recorded.map((item) => <li key={item}>{item}</li>)}
            </ul>
          </section>
          <section aria-labelledby="activity-who">
            <h2 id="activity-who" className="m-0 text-xl font-semibold">{t.whoTitle}</h2>
            <p className="m-0 mt-2">{t.who}</p>
          </section>
          <section aria-labelledby="activity-kept">
            <h2 id="activity-kept" className="m-0 text-xl font-semibold">{t.keptTitle}</h2>
            <p className="m-0 mt-2">{t.kept(policy.retentionDays)}</p>
          </section>
          <p className="m-0">{t.decline}</p>
        </div>
      ) : null}
    </TestDayShell>
  );
}
