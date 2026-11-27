import { TriangleAlert } from "lucide-react";
import { deviceCheck as t } from "@/strings";
import { ActionBar, ResultList, ResultRow } from "../CardParts";
import { StepHeading } from "../DeviceCheckPage";
import type { DeviceCheckApi } from "./types";

/** The ready step waits for Continue (Ctrl+Enter): nothing moves on by itself (WCAG 2.2.1). */
export function DonePhase({ dc }: { dc: DeviceCheckApi }) {
  const c = dc.context;
  const camera = c.cameras[c.cameraIndex]?.label;
  const output = c.outputs[c.outputIndex]?.label;
  const join = (status: string, device?: string) => (device ? `${status} · ${device}` : status);

  return (
    <>
      <StepHeading>{t.ui.done.title}</StepHeading>
      <ResultList label={t.ui.done.resultsLabel}>
        <ResultRow label={t.ui.done.camera} strongLabel>
          {c.cameraSkipped ? t.ui.done.cameraSkippedResult : join(t.ui.done.cameraResult, camera)}
        </ResultRow>
        {c.result.microphoneOk === true ? (
          <ResultRow label={t.ui.done.microphone} strongLabel>
            {join(t.ui.done.microphoneResult, c.mics[c.micIndex]?.label)}
          </ResultRow>
        ) : null}
        {c.result.microphoneOk === false ? (
          <ResultRow
            label={t.ui.done.microphone}
            strongLabel
            icon={<TriangleAlert aria-hidden className="size-[1.5em] shrink-0 text-warning-foreground" />}
          >
            <span className="text-warning-foreground">{t.ui.done.microphoneFlagged}</span>
          </ResultRow>
        ) : null}
        <ResultRow label={t.ui.done.speakers} strongLabel>
          {join(t.ui.done.speakersResult, output)}
        </ResultRow>
        <ResultRow label={t.ui.done.input} strongLabel icon={null}>
          {c.result.gestureAvailable
            ? t.ui.done.inputGesture
            : dc.gestures?.settings.enabled === false && dc.gestures.ignored.length === 0
              ? t.ui.done.inputGesturesOff
              : t.ui.done.inputKeyboard}
        </ResultRow>
      </ResultList>
      <ActionBar onClick={dc.primary} label={t.ui.done.goNow} />
    </>
  );
}
