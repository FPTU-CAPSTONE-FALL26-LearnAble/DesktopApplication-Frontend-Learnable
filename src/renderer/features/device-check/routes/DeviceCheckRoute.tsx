import { useNavigate } from "react-router";
import { Button } from "@/shared/ui/primitives/button";
import { Card } from "@/shared/ui/primitives/card";
import { useRouteAnnouncer } from "@/shared/a11y/useRouteAnnouncer";
import type {
  AudioErrorReason,
  CameraErrorReason,
  Ports,
} from "../machine/types";
import { useDeviceCheck } from "../hooks/useDeviceCheck";
import { deviceCheck as t } from "../strings";

/**
 * SCR-21 Device Check (FR-37) — một cột, lời dẫn qua aria-live (không hiện bảng
 * "đang đọc"), mọi phím tắt Ctrl đều có `<button>` thật (BR-09). CHỈ có đường sang
 * SCR-22 ở trạng thái `done` — không nút/điều khiển nào rời màn khi camera hoặc
 * loa chưa đạt (AC4, spec §10 kịch bản 12).
 *
 * `ports` inject được để test render (jsdom không có camera/loa thật).
 */
export function DeviceCheckRoute({ ports }: { ports?: Ports } = {}) {
  const navigate = useNavigate();
  useRouteAnnouncer(t.pageTitle, t.title);
  const dc = useDeviceCheck({
    ports,
    onDone: () => navigate("/cho-thi", { replace: true }),
  });

  const stepLabel =
    dc.phase === "audio" || dc.phase === "audioError"
      ? t.stepAudio
      : dc.phase === "done"
        ? null
        : t.stepCamera;

  const current = dc.context;
  const camera = current.cameras[current.cameraIndex];
  const output = current.outputs[current.outputIndex];

  return (
    <main
      id="main"
      className="mx-auto flex min-h-dvh w-full max-w-xl flex-col justify-center gap-6 p-6"
    >
      <Card className="flex flex-col gap-5">
        <header className="flex flex-col gap-1">
          <h1 tabIndex={-1} className="text-[length:var(--text-2xl)] font-bold">
            {t.title}
          </h1>
          {stepLabel ? (
            <p className="text-[var(--muted-foreground)]">{stepLabel}</p>
          ) : null}
        </header>

        {dc.phase === "intro" ? (
          <>
            <p>{t.intro}</p>
            <Button onClick={dc.primary}>{t.start}</Button>
          </>
        ) : null}

        {dc.phase === "camera" ? (
          <p aria-live="polite">{t.checkingCamera}</p>
        ) : null}

        {dc.phase === "cameraOk" ? (
          <>
            <p aria-live="polite">{t.cameraOk}</p>
            {camera ? (
              <DeviceSwitcher
                label={t.cameraSelectLabel}
                deviceLabel={camera.label}
                index={current.cameraIndex}
                total={current.cameras.length}
                onPrev={dc.prevDevice}
                onNext={dc.nextDevice}
              />
            ) : null}
            <Button onClick={dc.primary}>{t.continue}</Button>
          </>
        ) : null}

        {dc.phase === "cameraError" && current.errorReason ? (
          <>
            <p role="alert" className="font-medium text-destructive">
              {t.cameraError(current.errorReason as CameraErrorReason)}
            </p>
            <Button onClick={dc.primary}>{t.tryAgain}</Button>
          </>
        ) : null}

        {dc.phase === "audio" ? (
          <>
            <p aria-live="polite">{t.audioQuestion}</p>
            {output ? (
              <DeviceSwitcher
                label={t.outputSelectLabel}
                deviceLabel={output.label}
                index={current.outputIndex}
                total={current.outputs.length}
                onPrev={dc.prevDevice}
                onNext={dc.nextDevice}
              />
            ) : null}
            <div className="flex flex-wrap gap-3">
              <Button onClick={dc.heard}>{t.heard}</Button>
              <Button variant="secondary" onClick={dc.notHeard}>
                {t.notHeard}
              </Button>
              <Button variant="ghost" onClick={dc.repeat}>
                {t.replay}
              </Button>
            </div>
          </>
        ) : null}

        {dc.phase === "audioError" && current.errorReason ? (
          <>
            <p role="alert" className="font-medium text-destructive">
              {t.audioError(
                current.errorReason as AudioErrorReason,
                current.outputsTried.length,
                current.outputs.length,
              )}
            </p>
            <Button onClick={dc.primary}>{t.tryAgain}</Button>
          </>
        ) : null}

        {dc.phase === "done" ? (
          <>
            <p aria-live="polite">{t.done}</p>
            <p className="text-[var(--muted-foreground)]">{dc.countdown}s</p>
            <Button onClick={dc.primary}>{t.goNow}</Button>
          </>
        ) : null}
      </Card>

      <p className="text-center text-[var(--muted-foreground)]">
        {t.keyboardHints}
      </p>
    </main>
  );
}

/** Chỉ báo thiết bị + hai nút đổi (bản thật của Ctrl+←/→, BR-09). */
function DeviceSwitcher(props: {
  label: string;
  deviceLabel: string;
  index: number;
  total: number;
  onPrev: () => void;
  onNext: () => void;
}) {
  return (
    <div className="flex items-center gap-3">
      <span>
        {props.label}: {props.deviceLabel} ({props.index + 1}/{props.total})
      </span>
      <Button
        variant="secondary"
        onClick={props.onPrev}
        aria-label={`${t.prevDevice} ${props.label}`}
        disabled={props.total <= 1}
      >
        {t.prevDevice}
      </Button>
      <Button
        variant="secondary"
        onClick={props.onNext}
        aria-label={`${t.nextDevice} ${props.label}`}
        disabled={props.total <= 1}
      >
        {t.nextDevice}
      </Button>
    </div>
  );
}
