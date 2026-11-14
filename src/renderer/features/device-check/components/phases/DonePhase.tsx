import { Keyboard, Timer } from "lucide-react";
import { deviceCheck as t } from "../../strings";
import { ActionBar, CardHeader, ResultList, ResultRow } from "../CardParts";
import { StatusBand } from "../StatusBand";
import type { DeviceCheckApi } from "./types";

export function DonePhase({ dc }: { dc: DeviceCheckApi }) {
  const c = dc.context;
  const camera = c.cameras[c.cameraIndex]?.label;
  const output = c.outputs[c.outputIndex]?.label;

  return (
    <>
      <CardHeader title={t.ui.done.title} />
      <div className="px-10 pt-7 pb-9">
        <ResultList label={t.ui.done.resultsLabel}>
          <ResultRow label={t.ui.done.camera} strongLabel>
            {c.cameraSkipped
              ? t.ui.done.cameraSkippedResult
              : camera
                ? `${t.ui.done.cameraResult} · ${camera}`
                : t.ui.done.cameraResult}
          </ResultRow>
          <ResultRow label={t.ui.done.speakers} strongLabel>
            {output
              ? `${t.ui.done.speakersResult} · ${output}`
              : t.ui.done.speakersResult}
          </ResultRow>
          <ResultRow
            label={t.ui.done.input}
            strongLabel
            icon={
              <span
                aria-hidden
                className="flex size-[1.75em] shrink-0 items-center justify-center rounded-full bg-secondary"
              >
                <Keyboard className="size-[1em]" />
              </span>
            }
          >
            {c.result.gestureAvailable
              ? t.ui.done.inputGesture
              : dc.gestures?.settings.enabled === false && dc.gestures.ignored.length === 0
                ? t.ui.done.inputGesturesOff
                : t.ui.done.inputKeyboard}
          </ResultRow>
        </ResultList>
      </div>
      <StatusBand tone="info" icon={<Timer />}>
        {t.ui.done.band(dc.countdown)}
      </StatusBand>
      <ActionBar onClick={dc.primary} label={t.ui.done.goNow} />
    </>
  );
}
