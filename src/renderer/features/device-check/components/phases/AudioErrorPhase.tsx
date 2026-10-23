import { X } from "lucide-react";
import { deviceCheck as t } from "../../strings";
import {
  ActionBar,
  CardHeader,
  FixSteps,
  KeyValueList,
  KeyValueRow,
} from "../CardParts";
import { StatusBand } from "../StatusBand";
import type { DeviceCheckApi } from "./types";

export function AudioErrorPhase({ dc }: { dc: DeviceCheckApi }) {
  const c = dc.context;
  const tried = c.outputs.filter((o) => c.outputsTried.includes(o.deviceId));

  return (
    <>
      <CardHeader
        title={t.ui.audioError.title}
        lead={t.ui.audioError.lead}
        warn
      />
      <div className="px-10 pt-6 pb-9">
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
      <StatusBand
        tone="danger"
        icon={<X className="text-destructive" strokeWidth={2.5} />}
      >
        {t.ui.audioError.band(c.audioAttempts + 1)}
      </StatusBand>
      <ActionBar onClick={dc.primary} label={t.ui.audioError.tryAgain} />
    </>
  );
}
