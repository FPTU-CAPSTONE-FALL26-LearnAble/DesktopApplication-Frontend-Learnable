import { useNavigate } from "react-router";
import { Card } from "@/shared/ui/primitives";
import { useRouteAnnouncer } from "@/shared/a11y/useRouteAnnouncer";
import { AssessmentPlayerShell } from "@/shared/ui/patterns/exam/AssessmentPlayerShell";
import type { Phase, Ports } from "../machine/types";
import { useDeviceCheck } from "../hooks/useDeviceCheck";
import { deviceCheck as t } from "../strings";
import { StepBar } from "../components/StepBar";
import { KeyHints } from "../components/KeyHints";
import { ScreenName } from "../components/ScreenName";
import { IntroPhase } from "../components/phases/IntroPhase";
import { CameraPhase } from "../components/phases/CameraPhase";
import { CameraErrorPhase } from "../components/phases/CameraErrorPhase";
import { AudioPhase } from "../components/phases/AudioPhase";
import { AudioErrorPhase } from "../components/phases/AudioErrorPhase";
import { DonePhase } from "../components/phases/DonePhase";
import type { DeviceCheckApi } from "../components/phases/types";

/**
 * SCR-21 Device Check (FR-37) — dựng theo canvas "FR-37 Device Check – Desktop".
 * Một cột: thẻ (tiêu đề → nội dung → dải trạng thái → hành động chính); thanh
 * bước rồi gợi ý phím ở đáy. Mọi phím Ctrl đều có control thật (BR-09).
 * Bản đứng riêng (demo FR-37); trong luồng ngày thi, TD-04 (features/exam-day)
 * dùng lại PhaseContent + hintsFor trong khung test-day. `ports` inject để test.
 */
export function DeviceCheckRoute({
  ports,
  doneTo = "/desktop-demos/home",
}: { ports?: Ports; doneTo?: string } = {}) {
  const navigate = useNavigate();
  useRouteAnnouncer(t.pageTitle, t.ui.intro.title);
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
          <StepBar phase={dc.phase} />
          <KeyHints items={hintsFor(dc.phase)} />
        </footer>
      }
    >
      {/* Chỉ vùng nội dung cuộn; header/footer đứng yên. `m-auto` căn giữa khi
          vừa, và bắt đầu từ trên khi thẻ cao hơn vùng nhìn (không bị cắt đầu). */}
      <main
        id="main"
        className="flex min-h-0 flex-1 overflow-y-auto px-6 py-10"
      >
        <div className="m-auto w-full max-w-4xl">
          <Card className="w-full gap-0 rounded-xl py-0 text-base">
            <PhaseContent dc={dc} />
          </Card>
        </div>
      </main>
    </AssessmentPlayerShell>
  );
}

export function PhaseContent({ dc }: { dc: DeviceCheckApi }) {
  switch (dc.phase) {
    case "intro":
      return <IntroPhase dc={dc} />;
    case "camera":
    case "cameraOk":
      return <CameraPhase dc={dc} />;
    case "cameraError":
      return <CameraErrorPhase dc={dc} />;
    case "audio":
      return <AudioPhase dc={dc} />;
    case "audioError":
      return <AudioErrorPhase dc={dc} />;
    case "done":
      return <DonePhase dc={dc} />;
    default:
      return null;
  }
}

/* ── Gợi ý phím theo từng màn ──────────────────────────────────────────── */

export function hintsFor(phase: Phase): { keys: string; label: string }[] {
  const h = t.ui.hints;
  switch (phase) {
    case "intro":
      return [
        { keys: "Ctrl + Enter", label: t.ui.intro.start },
        { keys: "Ctrl + 5", label: h.repeatGuide },
      ];
    case "camera":
    case "cameraOk":
      return [
        { keys: "Ctrl + Enter", label: t.ui.camera.continue },
        { keys: "Ctrl + ← / →", label: h.switchCamera },
        { keys: "Ctrl + 5", label: h.repeatGuide },
      ];
    case "cameraError":
      return [
        { keys: "Ctrl + Enter", label: t.ui.cameraError.tryAgain },
        { keys: "Ctrl + 5", label: h.repeatMessage },
      ];
    case "audio":
      return [
        { keys: "Ctrl + 1", label: h.heard },
        { keys: "Ctrl + 2", label: h.notHeard },
        { keys: "Ctrl + 5", label: h.playAgain },
        { keys: "Ctrl + ← / →", label: h.switchOutput },
      ];
    case "audioError":
      return [
        { keys: "Ctrl + Enter", label: t.ui.audioError.tryAgain },
        { keys: "Ctrl + 5", label: h.repeatMessage },
      ];
    case "done":
      return [
        { keys: "Ctrl + Enter", label: t.ui.done.goNow },
        { keys: "Ctrl + 5", label: h.repeatMessage },
      ];
    default:
      return [];
  }
}
