import { useEffect, useRef, type ReactNode } from "react";
import type { HeadingParts } from "@/lib/accessibility/useHeadingContext";
import type { Phase } from "../machine/types";
import { deviceCheck as t } from "@/strings";
import { DeviceProgress } from "./DeviceProgress";

/** The step heading each phase renders; focus moves here when a new step opens. */
export const STEP_HEADING_ID = "device-step-heading";
/** The one-line instruction under the page heading. */
export const STEP_LEAD_ID = "device-step-lead";

/**
 * What the page heading says when the check opens: `deviceCheck.intro`, with its shown parts (the lead and the intro
 * step heading) read from the screen and only the keyboard hint as hidden text. `prefix`: said first ("You are checked in…").
 */
export const introHeadingParts = (prefix?: string): HeadingParts => [
  prefix && { text: prefix },
  { id: STEP_LEAD_ID },
  { id: STEP_HEADING_ID },
  { text: t.introKeys },
];

/** Phases that share one heading: moving between them must not re-read it. */
const stepOf: Record<Phase, string> = {
  intro: "intro",
  camera: "camera",
  cameraOk: "camera",
  cameraError: "cameraError",
  micPrepare: "micPrepare",
  recording: "micPrepare",
  playback: "playback",
  noVoice: "noVoice",
  audio: "audio",
  audioError: "audioError",
  done: "done",
};

const leadOf: Record<Phase, string> = {
  intro: t.ui.intro.lead,
  camera: t.ui.camera.lead,
  cameraOk: t.ui.camera.lead,
  cameraError: t.ui.cameraError.lead,
  micPrepare: t.ui.mic.lead,
  recording: t.ui.mic.lead,
  playback: t.ui.audio.lead,
  noVoice: t.ui.mic.lead,
  audio: t.ui.audio.lead,
  audioError: t.ui.audioError.lead,
  done: t.ui.done.lead,
};

/**
 * One layout for every device-check step: page heading + one-line instruction,
 * then the progress rail beside the step's own content. The page heading stays
 * the same, so on each new step focus goes to that step's heading instead
 * (the screen's entry focus on the page heading is left to the route).
 */
export function DeviceCheckPage({
  phase,
  title,
  children,
}: {
  phase: Phase;
  title: string;
  children: ReactNode;
}) {
  const step = stepOf[phase];
  const previous = useRef(step);
  useEffect(() => {
    if (previous.current === step) return;
    previous.current = step;
    document.getElementById(STEP_HEADING_ID)?.focus();
  }, [step]);

  return (
    <>
      <div className="flex flex-col items-center gap-2.5 text-center">
        <h1 className="m-0 text-3xl/snug font-semibold outline-none">{title}</h1>
        <p id={STEP_LEAD_ID} className="m-0 max-w-prose text-base text-muted-foreground">{leadOf[phase]}</p>
      </div>
      <div className="mt-4 grid grid-cols-[minmax(12em,16em)_minmax(0,1fr)] gap-x-16 gap-y-8 max-md:grid-cols-1">
        <DeviceProgress phase={phase} />
        <section aria-labelledby={STEP_HEADING_ID} className="flex max-w-[40em] min-w-0 flex-col gap-6">
          {children}
        </section>
      </div>
    </>
  );
}

/** The step's own heading (h2): the target focus moves to when the step opens. */
export function StepHeading({ children }: { children: ReactNode }) {
  return (
    <h2 id={STEP_HEADING_ID} tabIndex={-1} className="m-0 flex items-center gap-3 text-2xl/snug font-semibold outline-none">
      {children}
    </h2>
  );
}
