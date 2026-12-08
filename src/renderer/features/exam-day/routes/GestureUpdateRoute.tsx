import { CircleCheck, Hand, RefreshCw, TriangleAlert, Volume2 } from "lucide-react";
import { TestDayShell } from "../components/TestDayShell";
import { TestDayFooter } from "../components/TestDayFooter";
import { StatusBanner } from "../components/StatusBanner";
import { useTestDayIdentity, useTestDayScreen } from "../hooks/useTestDayScreen";
import { useTestDayState } from "../store/testDayStore";
import { testDayController } from "../runtime";
import { testDay } from "@/strings";
import { announce } from "@/shared/a11y/announcer";
import { Button } from "@/shared/ui/primitives/button";
import { Progress } from "@/shared/ui/primitives/progress";
import type { GestureConfiguration } from "@shared/contracts/gestureConfiguration";
import { LogOutButton } from "./ConfirmExamRoute";

const t = testDay.gestureUpdate;

/** "TWO_FINGERS" → "Two fingers": the exam service's codes read as plain words. */
const codeName = (code: string): string => {
  const words = code.toLowerCase().replaceAll("_", " ").trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
};

const enabledBindings = (configuration: GestureConfiguration | null) =>
  configuration?.isEnabled ? configuration.bindings.filter((binding) => binding.isEnabled) : [];

/** What "Listen to input guide" says for a configuration. */
export function inputGuide(configuration: GestureConfiguration): string {
  return t.guide(configuration.version ?? null, configuration.isEnabled,
    enabledBindings(configuration).map((binding) => `${codeName(binding.gestureCode)}: ${codeName(binding.actionCode)}`));
}

/**
 * SCR-70 Input Mapping Update (UC-68). Shown first after sign-in when the university's hand gesture settings differ
 * from the ones on this computer, or could not be read. The new version downloads and installs by itself; the student
 * continues only once it is installed (BR-26). A failed download blocks the screen and is retried by itself.
 */
export function GestureUpdateRoute() {
  const configuration = useTestDayState((s) => s.context.gestureUpdate ?? null);
  const phase = useTestDayState((s) => s.context.gestureUpdatePhase ?? "downloading");
  const identity = useTestDayIdentity();
  const lead = t.lead;
  const status = phase === "installed" ? t.installed(configuration?.version ?? null) : phase === "failed" ? t.failed : t.downloading;
  const bindings = enabledBindings(configuration);
  const progress = phase === "installed" ? 100 : phase === "failed" ? 0 : null;

  useTestDayScreen({
    pageTitle: t.pageTitle,
    entry: `${t.title}. ${lead} ${status}`,
    status,
    repeat: `${t.title}. ${lead} ${status}`,
    urgent: phase === "failed",
    announceChanges: true,
  });

  return (
    <TestDayShell step="signIn" identity={identity}
      footer={<TestDayFooter secondary={<LogOutButton />}
        action={{ label: t.action, onPress: () => void testDayController.updateGestureSettings(), disabled: phase !== "installed" }} />}
    >
      <h1 className="m-0 text-3xl/snug font-semibold outline-none">{t.title}</h1>
      <section aria-label={testDay.common.introLabel}>
        <p className="m-0 max-w-225 text-base">{lead}</p>
      </section>
      <div className="flex max-w-225 flex-col gap-2">
        {/* The shared Progress does not pass its value to the progressbar it renders (always "indeterminate"), so the
            role is carried here and the bar itself is only drawn. */}
        <div role="progressbar" aria-label={t.progressLabel} aria-valuemin={0} aria-valuemax={100}
          aria-valuenow={progress ?? undefined} data-state={progress === 100 ? "complete" : progress === null ? "indeterminate" : "loading"}>
          <Progress aria-hidden value={progress} />
        </div>
        <StatusBanner tone={phase === "installed" ? "success" : phase === "failed" ? "danger" : "info"}
          icon={phase === "installed" ? <CircleCheck /> : phase === "failed" ? <TriangleAlert /> : <Hand />}>
          {status}
        </StatusBanner>
      </div>
      {phase === "failed" ? (
        <div>
          <Button variant="outline" onClick={() => void testDayController.retryGestureUpdate()}>
            <RefreshCw aria-hidden />{t.retry}
          </Button>
        </div>
      ) : null}
      {phase === "installed" && configuration ? (
        <section aria-labelledby="gesture-update-summary" className="flex max-w-225 flex-col gap-2 text-base">
          <h2 id="gesture-update-summary" className="m-0 text-xl font-semibold">{t.summaryTitle}</h2>
          {configuration.version ? <p className="m-0">{t.version(configuration.version)}</p> : null}
          <p className="m-0">{configuration.isEnabled ? t.on : t.off}</p>
          {configuration.isEnabled ? (bindings.length ? (
            <ul className="m-0 flex list-disc flex-col gap-1 pl-6">
              {bindings.map((binding) => (
                <li key={binding.gestureCode}>{`${codeName(binding.gestureCode)}: ${codeName(binding.actionCode)}`}</li>
              ))}
            </ul>
          ) : <p className="m-0">{t.none}</p>) : null}
          <div>
            <Button variant="outline" onClick={() => announce(inputGuide(configuration))}>
              <Volume2 aria-hidden />{t.listen}
            </Button>
          </div>
        </section>
      ) : null}
    </TestDayShell>
  );
}
