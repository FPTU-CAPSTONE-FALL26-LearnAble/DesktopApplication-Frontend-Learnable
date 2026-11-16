import type { ReactNode } from "react";
import { Headphones } from "lucide-react";
import { deviceCheck as t } from "../../strings";
import { ActionBar } from "../CardParts";
import { StepHeading } from "../DeviceCheckPage";
import type { DeviceCheckApi } from "./types";

/** `note`: the exam-day timing line ("The exam is open…"), said only on this step. */
export function IntroPhase({ dc, note }: { dc: DeviceCheckApi; note?: ReactNode }) {
  return (
    <>
      <StepHeading>
        <Headphones aria-hidden className="size-[1.4em] shrink-0 text-primary" strokeWidth={2} />
        {t.ui.intro.heading}
      </StepHeading>
      {note ? <p className="m-0 text-base text-muted-foreground">{note}</p> : null}
      <ActionBar onClick={dc.primary} label={t.ui.intro.start} />
    </>
  );
}
