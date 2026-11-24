import { useContext } from "react";
import { TriangleAlert } from "lucide-react";
import { Button, Kbd } from "@/shared/ui/primitives";
import { deviceCheck as t } from "../../strings";
import { ActionBar, EmbeddedContext, ResultList, ResultRow } from "../CardParts";
import { StepHeading } from "../DeviceCheckPage";
import type { DeviceCheckApi } from "./types";

/**
 * "Continuing in 5 seconds." + Stop timer (Ctrl+3). Not a live region: the hook
 * announces the countdown once on arrival and again only when it is stopped.
 */
export function DoneTimer({ dc }: { dc: DeviceCheckApi }) {
  if (dc.timerStopped) return <span className="text-base text-muted-foreground">{t.ui.done.stopped}</span>;
  return (
    <>
      <span className="text-base text-muted-foreground">{t.ui.done.band(dc.countdown)}</span>
      <Button size="xl" variant="outline" onClick={dc.stopTimer} aria-keyshortcuts="Control+3" className="max-h-[3.5em]">
        {t.ui.done.stopTimer}
        <Kbd size="exam" aria-hidden>Ctrl + 3</Kbd>
      </Button>
    </>
  );
}

export function DonePhase({ dc }: { dc: DeviceCheckApi }) {
  const c = dc.context;
  const camera = c.cameras[c.cameraIndex]?.label;
  const output = c.outputs[c.outputIndex]?.label;
  const embedded = useContext(EmbeddedContext);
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
      {embedded ? null : (
        <div className="flex flex-wrap items-center gap-4">
          <DoneTimer dc={dc} />
        </div>
      )}
      <ActionBar onClick={dc.primary} label={t.ui.done.goNow} />
    </>
  );
}
