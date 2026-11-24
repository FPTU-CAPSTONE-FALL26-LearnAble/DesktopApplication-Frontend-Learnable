import { useContext } from "react";
import { Play, TriangleAlert } from "lucide-react";
import { Button, Kbd } from "@/shared/ui/primitives";
import { cn } from "@/shared/ui/cn";
import { deviceCheck as t } from "../../strings";
import { ActionBar, EmbeddedContext } from "../CardParts";
import { DeviceChange } from "../DeviceChange";
import { StepHeading } from "../DeviceCheckPage";
import type { DeviceCheckApi } from "./types";

const m = t.ui.mic;
const LEVEL_BARS = 24;

/** Get ready · Speak · Listen: where the speaker test stands. Words carry the state; the dots are decorative. */
function Stages({ current }: { current: 0 | 1 | 2 }) {
  return (
    <ol aria-label={m.stagesLabel} className="m-0 flex list-none flex-wrap gap-2 p-0 text-base">
      {m.stages.map((label, index) => (
        <li
          key={label}
          aria-current={index === current ? "step" : undefined}
          className={cn(
            "flex items-center gap-2 rounded-full py-1 pr-3 pl-1",
            index === current ? "bg-secondary font-semibold text-foreground" : "text-muted-foreground",
          )}
        >
          <span
            aria-hidden
            className={cn(
              "flex size-[1.75em] items-center justify-center rounded-full text-sm font-semibold",
              index === current ? "bg-primary text-primary-foreground" : "border-2 border-border",
            )}
          >
            {index + 1}
          </span>
          {label}
          {index < current ? <span className="sr-only">, {t.ui.stepDone}</span> : null}
        </li>
      ))}
    </ol>
  );
}

/** "Microphone: Realtek…  [Change microphone  Ctrl + 4]". */
function MicChange({ dc }: { dc: DeviceCheckApi }) {
  const c = dc.context;
  const mic = c.mics[c.micIndex];
  if (!mic) return null;
  return (
    <DeviceChange
      label={<>{m.current} <strong className="font-semibold text-foreground">{mic.label}</strong></>}
      action={m.change}
      count={c.mics.length}
      onChange={dc.changeDevice}
    />
  );
}

/** A row of bars rising with the microphone level. Decorative: the words under it say whether a voice is heard. */
function LevelMeter({ level }: { level: number }) {
  const lit = Math.round(level * LEVEL_BARS);
  return (
    <div aria-hidden className="flex h-12 items-end gap-1">
      {Array.from({ length: LEVEL_BARS }, (_, index) => (
        <span
          key={index}
          className={cn("flex-1 rounded-sm", index < lit ? "bg-primary" : "bg-muted")}
          style={{ height: `${25 + ((index * 37) % 75)}%` }}
        />
      ))}
    </div>
  );
}

/** Get ready: what happens, in three steps, and the microphone in use. Nothing records until Ctrl+Enter. */
export function MicPreparePhase({ dc }: { dc: DeviceCheckApi }) {
  return (
    <>
      <StepHeading>{m.title}</StepHeading>
      <Stages current={0} />
      <p className="m-0 text-base text-muted-foreground">{m.lead}</p>
      <ol aria-label={m.stepsLabel} className="m-0 flex list-none flex-col p-0">
        {m.steps.map((step, index) => (
          <li key={step.title} className="grid grid-cols-[2.5em_1fr] items-start gap-4 border-t border-border py-3.5">
            <span aria-hidden className="flex size-[2.25em] items-center justify-center rounded-full bg-primary text-base font-semibold text-primary-foreground">
              {index + 1}
            </span>
            <span className="flex flex-col gap-0.5">
              <span className="text-lg font-semibold">{step.title}</span>
              <span className="text-base text-muted-foreground">{step.detail}</span>
            </span>
          </li>
        ))}
      </ol>
      <MicChange dc={dc} />
      <ActionBar onClick={dc.primary} label={m.start} disabled={dc.context.mics.length === 0} />
    </>
  );
}

/** Recording: seconds left, a level meter and whether a voice is coming through. */
export function RecordingPhase({ dc }: { dc: DeviceCheckApi }) {
  const level = dc.level ?? 0;
  const started = dc.level !== null;
  return (
    <>
      <StepHeading>{m.title}</StepHeading>
      <Stages current={1} />
      <div className="grid grid-cols-[7em_1fr] items-center gap-6 rounded-xl border-2 border-destructive px-6 py-5">
        <div className="flex flex-col items-center gap-1">
          <span className="font-mono text-5xl/none font-semibold">{started ? dc.recordSecondsLeft : "…"}</span>
          {started ? <span className="text-base text-muted-foreground">{m.secondsLeft(dc.recordSecondsLeft)}</span> : null}
        </div>
        <div className="flex min-w-0 flex-col gap-3">
          <p className="m-0 flex items-center gap-2.5 text-lg font-semibold">
            <span aria-hidden className="size-3.5 shrink-0 rounded-full bg-destructive" />
            {m.recording}
          </p>
          <LevelMeter level={level} />
          {started ? (
            <span className={cn("text-base font-semibold", level >= 0.25 ? "text-success-foreground" : "text-muted-foreground")}>
              {level >= 0.25 ? m.levelHeard : m.levelQuiet}
            </span>
          ) : null}
        </div>
      </div>
      <p className="m-0 text-base text-muted-foreground">{m.recordingNote}</p>
    </>
  );
}

/** The answers for the playback step. In the exam-day frame Yes and No live in the footer instead. */
function PlaybackAnswers({ dc }: { dc: DeviceCheckApi }) {
  return (
    <div role="group" aria-label={m.playbackTitle} className="flex flex-wrap gap-3">
      <Button size="xl" onClick={dc.heard} aria-keyshortcuts="Control+1">
        {m.yes}
        <Kbd size="exam" aria-hidden>Ctrl + 1</Kbd>
      </Button>
      <Button size="xl" variant="outline" onClick={dc.notHeard} aria-keyshortcuts="Control+2">
        {m.no}
        <Kbd size="exam" aria-hidden>Ctrl + 2</Kbd>
      </Button>
    </div>
  );
}

/** Playback: the speakers play the recording; did the student hear their own voice? */
export function PlaybackPhase({ dc }: { dc: DeviceCheckApi }) {
  const c = dc.context;
  const output = c.outputs[c.outputIndex];
  const embedded = useContext(EmbeddedContext);
  return (
    <>
      <StepHeading>{m.playbackTitle}</StepHeading>
      <Stages current={2} />
      <div className="flex flex-wrap items-center gap-4 rounded-xl bg-secondary px-5 py-4">
        <Button variant="outline" size="lg" onClick={dc.replay} aria-keyshortcuts="Control+3" className="shrink-0 text-base">
          <Play aria-hidden className="fill-current" />
          {m.playAgain}
          <Kbd size="exam" aria-hidden>Ctrl + 3</Kbd>
        </Button>
        {output ? <span className="text-base font-semibold">{m.playing(output.label)}</span> : null}
      </div>
      <DeviceChange
        label={t.ui.audio.notYours}
        action={t.ui.audio.change}
        count={c.outputs.length}
        onChange={dc.changeDevice}
      />
      <p className="m-0 text-base text-muted-foreground">{m.playbackBand}</p>
      {embedded ? null : <PlaybackAnswers dc={dc} />}
    </>
  );
}

/** No voice picked up: record again, change microphone, or test the speakers with a tone only. */
export function NoVoicePhase({ dc }: { dc: DeviceCheckApi }) {
  return (
    <>
      <StepHeading>
        <TriangleAlert aria-hidden className="size-[1.2em] shrink-0 text-warning-foreground" />
        {m.noVoiceTitle}
      </StepHeading>
      <Stages current={1} />
      <p className="m-0 rounded-lg bg-warning px-[1.1em] py-[0.9em] text-base font-semibold text-warning-foreground">
        {m.noVoiceBody}
      </p>
      <MicChange dc={dc} />
      <div>
        <Button size="lg" variant="outline" onClick={dc.toneOnly} aria-keyshortcuts="Control+3" className="text-base">
          {m.toneOnly}
          <Kbd size="exam" aria-hidden>Ctrl + 3</Kbd>
        </Button>
      </div>
      <p className="m-0 text-base text-muted-foreground">{m.noVoiceBand}</p>
      <ActionBar onClick={dc.primary} label={m.recordAgain} />
    </>
  );
}
