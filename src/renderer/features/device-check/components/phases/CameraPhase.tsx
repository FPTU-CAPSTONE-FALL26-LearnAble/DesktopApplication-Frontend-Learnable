import { Check, Keyboard, LoaderCircle } from "lucide-react";
import { deviceCheck as t } from "../../strings";
import { ActionBar, CardHeader, ResultList, ResultRow } from "../CardParts";
import { CameraPreview } from "../CameraPreview";
import { DeviceSelectRow } from "../DeviceSelectRow";
import { StatusBand } from "../StatusBand";
import type { DeviceCheckApi } from "./types";

/** `camera` (đang dò) và `cameraOk` dùng chung một màn; chỉ kết quả + nút khác nhau. */
export function CameraPhase({
  dc,
  previewStream,
}: {
  dc: DeviceCheckApi;
  previewStream?: MediaStream | null;
}) {
  const c = dc.context;
  const checking = dc.phase === "camera";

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
        <CameraPreview stream={previewStream} />
        {checking ? null : (
          <ResultList label={t.ui.camera.resultsLabel}>
            <ResultRow label={t.ui.camera.imageReceived}>
              {t.ui.camera.passed}
            </ResultRow>
            <ResultRow label={t.ui.camera.personInFrame}>
              {t.ui.camera.personDetected}
            </ResultRow>
            <ResultRow
              label={t.ui.camera.handGesture}
              icon={
                c.result.gestureAvailable ? undefined : (
                  <span
                    aria-hidden
                    className="flex size-7 shrink-0 items-center justify-center rounded-full bg-secondary"
                  >
                    <Keyboard className="size-4" />
                  </span>
                )
              }
            >
              {c.result.gestureAvailable
                ? t.ui.camera.gestureReady
                : t.ui.camera.gestureKeyboard}
            </ResultRow>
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
