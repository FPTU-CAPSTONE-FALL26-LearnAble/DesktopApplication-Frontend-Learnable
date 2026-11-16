import { TriangleAlert, X } from "lucide-react";
import { deviceCheck as t } from "../../strings";
import {
  ActionBar,
  FixSteps,
  KeyValueList,
  KeyValueRow,
} from "../CardParts";
import { StepHeading } from "../DeviceCheckPage";
import type { DeviceCheckApi } from "./types";

export function AudioErrorPhase({ dc }: { dc: DeviceCheckApi }) {
  const c = dc.context;
  const tried = c.outputs.filter((o) => c.outputsTried.includes(o.deviceId));

  return (
    <>
      <StepHeading>
        <TriangleAlert aria-hidden className="size-[1.2em] shrink-0 text-destructive" />
        {t.ui.audioError.title}
      </StepHeading>
      <div>
        <KeyValueList>
          <KeyValueRow label={t.ui.audioError.outputsTriedLabel}>
            {c.errorReason === "no-output" || tried.length === 0
              ? t.ui.audioError.noneFound
              : t.ui.tried(
                  tried.length,
                  c.outputs.length,
                  tried.map((d) => d.label),
                )}
          </KeyValueRow>
          <KeyValueRow label={t.ui.audioError.howToFixLabel}>
            <FixSteps steps={t.ui.audioError.fix} />
          </KeyValueRow>
        </KeyValueList>
      </div>
      <p className="m-0 flex items-center gap-2 text-base font-semibold">
        <X aria-hidden className="size-[1.1em] shrink-0 text-destructive" strokeWidth={2.5} />
        {t.ui.audioError.band(c.audioAttempts + 1)}
      </p>
      <ActionBar onClick={dc.primary} label={t.ui.audioError.tryAgain} />
    </>
  );
}
