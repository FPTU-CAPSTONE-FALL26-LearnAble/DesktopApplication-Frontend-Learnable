import { Headphones } from "lucide-react";
import { deviceCheck as t } from "../../strings";
import { ActionBar, CardHeader } from "../CardParts";
import { StatusBand } from "../StatusBand";
import type { DeviceCheckApi } from "./types";

const steps = [
  { n: 1, name: t.ui.steps.camera, what: t.ui.intro.rowCamera },
  { n: 2, name: t.ui.steps.speakers, what: t.ui.intro.rowSpeakers },
] as const;

export function IntroPhase({ dc }: { dc: DeviceCheckApi }) {
  return (
    <>
      <CardHeader title={t.ui.intro.title} lead={t.ui.intro.lead} />
      <ol className="m-0 flex list-none flex-col px-10 pt-6 pb-9">
        {steps.map((step) => (
          <li
            key={step.n}
            className="flex flex-wrap items-center gap-5 border-t border-border py-4.5 text-lg last:border-b"
          >
            <span
              aria-hidden
              className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-border bg-secondary font-semibold"
            >
              {step.n}
            </span>
            <span className="w-40 font-semibold">{step.name}</span>
            <span className="min-w-60 flex-1 leading-6.5">{step.what}</span>
          </li>
        ))}
      </ol>
      <StatusBand icon={<Headphones />}>{t.ui.intro.band}</StatusBand>
      <ActionBar onClick={dc.primary} label={t.ui.intro.start} />
    </>
  );
}
