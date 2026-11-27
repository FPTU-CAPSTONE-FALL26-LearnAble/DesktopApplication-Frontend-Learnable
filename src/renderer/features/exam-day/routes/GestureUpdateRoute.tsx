import { Hand } from "lucide-react";
import { TestDayShell } from "../components/TestDayShell";
import { TestDayFooter } from "../components/TestDayFooter";
import { StatusBanner } from "../components/StatusBanner";
import { useTestDayIdentity, useTestDayScreen } from "../hooks/useTestDayScreen";
import { useTestDayState } from "../store/testDayStore";
import { testDayController } from "../runtime";
import { testDay } from "@/strings";
import { installedGestureConfiguration } from "../gestureSetup";
import { LogOutButton } from "./ConfirmExamRoute";

const t = testDay.gestureUpdate;

/** "TWO_FINGERS" → "Two fingers": the exam service's codes read as plain words. */
const codeName = (code: string): string => {
  const words = code.toLowerCase().replaceAll("_", " ").trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
};

/**
 * Shown first after sign-in when the university's hand gesture settings differ from the ones on this computer (or
 * none are installed). The student cannot continue without updating; the device check and the exam then use the
 * installed version. Nothing else on the screen needs a decision, so the update is the single primary action.
 */
export function GestureUpdateRoute() {
  const configuration = useTestDayState((s) => s.context.gestureUpdate ?? null);
  const identity = useTestDayIdentity();
  const lead = installedGestureConfiguration() ? t.leadChanged : t.leadFirst;
  const bindings = configuration?.isEnabled ? configuration.bindings.filter((binding) => binding.isEnabled) : [];

  useTestDayScreen({
    pageTitle: t.pageTitle,
    entry: [{ id: "gesture-update-lead" }],
    status: t.status,
    repeat: `${t.title}. ${lead} ${t.status}`,
  });

  return (
    <TestDayShell step="signIn" identity={identity}
      footer={<TestDayFooter secondary={<LogOutButton />}
        action={{ label: t.action, onPress: () => void testDayController.updateGestureSettings(), disabled: !configuration }} />}
    >
      <h1 className="m-0 text-3xl/snug font-semibold outline-none">{t.title}</h1>
      <section aria-label={testDay.common.introLabel}>
        <p id="gesture-update-lead" className="m-0 max-w-225 text-base">{lead}</p>
      </section>
      <StatusBanner tone="info" icon={<Hand />}>{t.status}</StatusBanner>
      {configuration ? (
        <section aria-labelledby="gesture-update-summary" className="flex max-w-225 flex-col gap-2 text-base">
          <h2 id="gesture-update-summary" className="m-0 text-xl font-semibold">{t.summaryTitle}</h2>
          {configuration.version ? <p className="m-0">{t.version(configuration.version)}</p> : null}
          <p className="m-0">{configuration.isEnabled ? t.on : t.off}</p>
          {configuration.isEnabled ? (bindings.length ? (
            <ul className="m-0 list-disc space-y-1 pl-6">
              {bindings.map((binding) => (
                <li key={binding.gestureCode}>{`${codeName(binding.gestureCode)}: ${codeName(binding.actionCode)}`}</li>
              ))}
            </ul>
          ) : <p className="m-0">{t.none}</p>) : null}
        </section>
      ) : null}
    </TestDayShell>
  );
}
