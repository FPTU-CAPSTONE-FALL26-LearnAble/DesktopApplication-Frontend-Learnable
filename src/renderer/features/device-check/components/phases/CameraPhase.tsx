import { Check, Info, LoaderCircle } from "lucide-react";
import { deviceCheck as t } from "../../strings";
import { ActionBar } from "../CardParts";
import { CameraPreview } from "../CameraPreview";
import { DeviceChange } from "../DeviceChange";
import { StepHeading } from "../DeviceCheckPage";
import type { DeviceCheckApi } from "./types";

/**
 * `camera` (checking) and `cameraOk` share one step: heading, live preview, one
 * status line, then the camera in use. The status line is not a live region:
 * the hook announces each change once through the shared announcer.
 */
export function CameraPhase({ dc }: { dc: DeviceCheckApi }) {
  const c = dc.context;
  const checking = dc.phase === "camera";
  const notices = t.gestureNotices(dc.gestures);
  const current = c.cameras[c.cameraIndex];

  return (
    <>
      <StepHeading>{t.ui.camera.title}</StepHeading>
      <CameraPreview stream={dc.previewStream} />
      {checking ? (
        <p className="m-0 flex items-center gap-3 text-lg font-semibold">
          <LoaderCircle aria-hidden className="size-[1.25em] shrink-0 motion-safe:animate-spin" />
          {t.ui.camera.checking}
        </p>
      ) : (
        <p className="m-0 flex items-center gap-3 text-lg font-semibold text-success-foreground">
          <span aria-hidden className="flex size-[1.6em] shrink-0 items-center justify-center rounded-full bg-success">
            <Check className="size-[0.9em]" strokeWidth={3} />
          </span>
          {t.ui.camera.inFrame}
        </p>
      )}
      {!checking && notices.length ? (
        <ul aria-label={t.ui.camera.gestureSettings} className="m-0 flex list-none flex-col gap-2 p-0 text-base">
          {notices.map((notice) => (
            <li key={notice} className="flex gap-3">
              <Info aria-hidden className="mt-[0.2em] size-[1.1em] shrink-0" />
              {notice}
            </li>
          ))}
        </ul>
      ) : null}
      {current ? (
        <DeviceChange
          label={<>{t.ui.camera.current} <strong className="font-semibold text-foreground">{current.label}</strong></>}
          action={t.ui.camera.change}
          count={c.cameras.length}
          onChange={dc.changeDevice}
        />
      ) : null}
      <ActionBar onClick={dc.primary} label={t.ui.camera.continue} disabled={checking} />
    </>
  );
}
