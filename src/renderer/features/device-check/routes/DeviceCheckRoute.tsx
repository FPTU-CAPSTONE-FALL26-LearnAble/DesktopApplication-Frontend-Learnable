import { useNavigate } from "react-router";
import { useEffect } from "react";
import { AssessmentPlayerShell } from "@/shared/ui/patterns/exam/AssessmentPlayerShell";
import type { Ports } from "../machine/types";
import { useDeviceCheck } from "../hooks/useDeviceCheck";
import { deviceCheck as t } from "@/strings";
import { KeyHints } from "../components/KeyHints";
import { ScreenName } from "../components/ScreenName";
import { ActionBar } from "../components/CardParts";
import { DeviceCheckScreen, primaryLabel } from "../components/DeviceCheckScreen";

/**
 * SCR-21 Device Check (FR-37) on its own (the FR-37 demo). The same one-screen check as TD-04, with the main button
 * under the devices instead of in a footer. Every Ctrl key has a real control (BR-09). `ports` are injected in tests.
 */
export function DeviceCheckRoute({
  ports,
  doneTo = "/desktop-demos/home",
}: { ports?: Ports; doneTo?: string } = {}) {
  const navigate = useNavigate();
  useEffect(() => { document.title = t.pageTitle; }, []);
  const dc = useDeviceCheck({
    ports,
    onDone: () => navigate(doneTo, { replace: true }),
  });

  return (
    <AssessmentPlayerShell
      candidate={t.ui.topbar.candidate}
      trailing={<ScreenName>{t.ui.topbar.deviceCheck}</ScreenName>}
      footer={
        <footer className="shrink-0">
          <KeyHints items={[{ keys: "Ctrl + 5", label: t.ui.hints.repeat }]} />
        </footer>
      }
    >
      <main id="main" className="min-h-0 flex-1 overflow-y-auto">
        <div className="flex w-full max-w-310 flex-col gap-5.5 px-12 py-10">
          <DeviceCheckScreen dc={dc} title={t.ui.title} />
          <ActionBar onClick={dc.primary} label={primaryLabel(dc)} disabled={dc.blocker === "camera-checking"} />
        </div>
      </main>
    </AssessmentPlayerShell>
  );
}
