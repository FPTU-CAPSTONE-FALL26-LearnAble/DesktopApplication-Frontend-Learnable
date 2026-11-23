import { useNavigate } from "react-router";
import { useEffect, type ReactNode } from "react";
import { AssessmentPlayerShell } from "@/shared/ui/patterns/exam/AssessmentPlayerShell";
import type { Phase, Ports } from "../machine/types";
import { useDeviceCheck } from "../hooks/useDeviceCheck";
import { deviceCheck as t } from "../strings";
import { KeyHints } from "../components/KeyHints";
import { ScreenName } from "../components/ScreenName";
import { DeviceCheckPage } from "../components/DeviceCheckPage";
import { IntroPhase } from "../components/phases/IntroPhase";
import { CameraPhase } from "../components/phases/CameraPhase";
import { CameraErrorPhase } from "../components/phases/CameraErrorPhase";
import { AudioPhase } from "../components/phases/AudioPhase";
import { MicPreparePhase, NoVoicePhase, PlaybackPhase, RecordingPhase } from "../components/phases/MicPhases";
import { AudioErrorPhase } from "../components/phases/AudioErrorPhase";
import { DonePhase } from "../components/phases/DonePhase";
import type { DeviceCheckApi } from "../components/phases/types";

/**
 * SCR-21 Device Check (FR-37) — bản đứng riêng (demo FR-37). Cùng bố cục với
 * TD-04: tiêu đề + một dòng hướng dẫn, thanh tiến độ bên trái, nội dung bước bên
 * phải; các nút nằm trong nội dung, gợi ý phím ở đáy. Mọi phím Ctrl đều có
 * control thật (BR-09). TD-04 (features/exam-day) dùng lại DeviceCheckPage +
 * PhaseContent và chuyển các nút xuống footer. `ports` inject để test.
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
          <KeyHints items={hintsFor(dc.phase, dc.context)} />
        </footer>
      }
    >
      <main id="main" className="min-h-0 flex-1 overflow-y-auto">
        <div className="flex w-full max-w-310 flex-col gap-5.5 px-12 py-10">
          <DeviceCheckPage phase={dc.phase} title={t.ui.intro.title}>
            <PhaseContent dc={dc} />
          </DeviceCheckPage>
        </div>
      </main>
    </AssessmentPlayerShell>
  );
}

/** The current step's content. `introNote`: a timing line shown only on the first step. */
export function PhaseContent({ dc, introNote }: { dc: DeviceCheckApi; introNote?: ReactNode }) {
  switch (dc.phase) {
    case "intro":
      return <IntroPhase dc={dc} note={introNote} />;
    case "camera":
    case "cameraOk":
      return <CameraPhase dc={dc} />;
    case "cameraError":
      return <CameraErrorPhase dc={dc} />;
    case "micPrepare":
      return <MicPreparePhase dc={dc} />;
    case "recording":
      return <RecordingPhase dc={dc} />;
    case "playback":
      return <PlaybackPhase dc={dc} />;
    case "noVoice":
      return <NoVoicePhase dc={dc} />;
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

export function hintsFor(
  phase: Phase,
  context?: DeviceCheckApi["context"],
): { keys: string; label: string }[] {
  const h = t.ui.hints;
  const change = (count: number | undefined, label: string) =>
    (count ?? 0) > 1 ? [{ keys: "Ctrl + 4", label }] : [];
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
        ...change(context?.cameras.length, h.switchCamera),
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
        { keys: "Ctrl + 3", label: h.playAgain },
        ...change(context?.outputs.length, h.switchOutput),
        { keys: "Ctrl + 5", label: h.repeatQuestion },
      ];
    case "micPrepare":
      return [
        { keys: "Ctrl + Enter", label: t.ui.mic.start },
        ...change(context?.mics.length, h.switchMic),
        { keys: "Ctrl + 5", label: h.repeatGuide },
      ];
    case "recording":
      return [];
    case "playback":
      return [
        { keys: "Ctrl + 1", label: h.heard },
        { keys: "Ctrl + 2", label: h.notHeard },
        { keys: "Ctrl + 3", label: h.playAgain },
        ...change(context?.outputs.length, h.switchOutput),
        { keys: "Ctrl + 5", label: h.repeatQuestion },
      ];
    case "noVoice":
      return [
        { keys: "Ctrl + Enter", label: h.recordAgain },
        { keys: "Ctrl + 3", label: h.toneOnly },
        ...change(context?.mics.length, h.switchMic),
        { keys: "Ctrl + 5", label: h.repeatMessage },
      ];
    case "audioError":
      return [
        { keys: "Ctrl + Enter", label: t.ui.audioError.tryAgain },
        { keys: "Ctrl + 5", label: h.repeatMessage },
      ];
    case "done":
      return [
        { keys: "Ctrl + Enter", label: t.ui.done.goNow },
        { keys: "Ctrl + 3", label: h.stopTimer },
        { keys: "Ctrl + 5", label: h.repeatMessage },
      ];
    default:
      return [];
  }
}
