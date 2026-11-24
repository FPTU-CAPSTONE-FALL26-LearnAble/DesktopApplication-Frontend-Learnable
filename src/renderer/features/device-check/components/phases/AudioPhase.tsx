import { useContext } from "react";
import { Play } from "lucide-react";
import { Button, Kbd } from "@/shared/ui/primitives";
import { deviceCheck as t } from "../../strings";
import { EmbeddedContext } from "../CardParts";
import { DeviceChange } from "../DeviceChange";
import { StepHeading } from "../DeviceCheckPage";
import type { DeviceCheckApi } from "./types";

/** The answer buttons, Yes first. In the exam-day frame they live in the footer instead. */
export function AudioAnswers({ dc }: { dc: DeviceCheckApi }) {
  return (
    <div role="group" aria-label={t.ui.audio.title} className="flex flex-wrap gap-3">
      <Button size="xl" onClick={dc.heard} aria-keyshortcuts="Control+1">
        {t.ui.audio.yes}
        <Kbd size="exam" aria-hidden>Ctrl + 1</Kbd>
      </Button>
      <Button size="xl" variant="outline" onClick={dc.notHeard} aria-keyshortcuts="Control+2">
        {t.ui.audio.no}
        <Kbd size="exam" aria-hidden>Ctrl + 2</Kbd>
      </Button>
    </div>
  );
}

export function AudioPhase({ dc }: { dc: DeviceCheckApi }) {
  const c = dc.context;
  const output = c.outputs[c.outputIndex];
  const embedded = useContext(EmbeddedContext);

  return (
    <>
      <StepHeading>{t.ui.audio.title}</StepHeading>
      {c.micFailed ? (
        <p className="m-0 rounded-lg bg-info px-[1.1em] py-[0.9em] text-base font-semibold text-info-foreground">
          {t.ui.mic.toneFallback}
        </p>
      ) : null}
      <div className="flex items-center gap-4 rounded-xl bg-secondary px-5 py-4">
        <Button variant="outline" size="lg" onClick={dc.replay} aria-keyshortcuts="Control+3" className="shrink-0 text-base">
          <Play aria-hidden className="fill-current" />
          {t.ui.audio.play}
          <Kbd size="exam" aria-hidden>Ctrl + 3</Kbd>
        </Button>
        {output ? <span className="text-base font-semibold">{t.ui.audio.playing(output.label)}</span> : null}
      </div>
      <DeviceChange
        label={t.ui.audio.notYours}
        action={t.ui.audio.change}
        count={c.outputs.length}
        onChange={dc.changeDevice}
      />
      <p className="m-0 text-base text-muted-foreground">{t.ui.audio.band}</p>
      {embedded ? null : <AudioAnswers dc={dc} />}
    </>
  );
}
