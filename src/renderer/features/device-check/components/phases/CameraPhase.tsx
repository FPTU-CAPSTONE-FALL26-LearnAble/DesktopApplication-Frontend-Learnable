import { Check, Info, Keyboard, LoaderCircle } from "lucide-react";
import { deviceCheck as t } from "../../strings";
import { ActionBar, CardHeader, ResultList, ResultRow } from "../CardParts";
import { CameraPreview } from "../CameraPreview";
import { DeviceSelectRow } from "../DeviceSelectRow";
import { StatusBand } from "../StatusBand";
import type { DeviceCheckApi } from "./types";

/** `camera` (đang dò) và `cameraOk` dùng chung một màn; chỉ kết quả + nút khác nhau. */
export function CameraPhase({ dc }: { dc: DeviceCheckApi }) {
  const c = dc.context;
  const checking = dc.phase === "camera";
  // A university that disabled gesture input is not asked about; its notices are still read out.
  const gesturesOff = dc.gestures?.settings.enabled === false;
  const notices = t.gestureNotices(dc.gestures);

  return (
    <>
      <CardHeader title={t.ui.camera.title} />
      <div className="flex flex-col gap-6 px-10 pt-6 pb-8">
        <DeviceSelectRow
          label={t.ui.camera.selectLabel}
          devices={c.cameras}
          index={c.cameraIndex}
          defaultSuffix={t.ui.device.autoSelected}
          onSelect={dc.selectCamera}
          onPrev={dc.prevDevice}
          onNext={dc.nextDevice}
        />
        <CameraPreview stream={dc.previewStream} />
        {checking ? null : (
          <ResultList label={t.ui.camera.resultsLabel}>
            <ResultRow label={t.ui.camera.imageReceived}>
              {t.ui.camera.passed}
            </ResultRow>
            <ResultRow label={t.ui.camera.personInFrame}>
              {t.ui.camera.personDetected}
            </ResultRow>
            {gesturesOff ? null : <ResultRow
              label={t.ui.camera.handGesture}
              icon={
                c.result.gestureAvailable ? undefined : (
                  <span
                    aria-hidden
                    className="flex size-[1.75em] shrink-0 items-center justify-center rounded-full bg-secondary"
                  >
                    <Keyboard className="size-[1em]" />
                  </span>
                )
              }
            >
              {c.result.gestureAvailable
                ? t.ui.camera.gestureReady
                : t.ui.camera.gestureKeyboard}
            </ResultRow>}
            {notices.length ? (
              <ResultRow
                label={t.ui.camera.gestureSettings}
                icon={
                  <span
                    aria-hidden
                    className="flex size-[1.75em] shrink-0 items-center justify-center self-start rounded-full bg-secondary"
                  >
                    <Info className="size-[1em]" />
                  </span>
                }
              >
                <ul className="m-0 flex list-none flex-col gap-2 p-0">
                  {notices.map((notice) => <li key={notice}>{notice}</li>)}
                </ul>
              </ResultRow>
            ) : null}
          </ResultList>
        )}
      </div>
      {checking ? (
        <StatusBand
          icon={<LoaderCircle className="motion-safe:animate-spin" />}
        >
          {t.ui.camera.checking}
        </StatusBand>
      ) : (
        <StatusBand tone="success" icon={<Check strokeWidth={2.5} />}>
          {t.ui.camera.band}
        </StatusBand>
      )}
      <ActionBar
        onClick={dc.primary}
        label={t.ui.camera.continue}
        disabled={checking}
      />
    </>
  );
}
