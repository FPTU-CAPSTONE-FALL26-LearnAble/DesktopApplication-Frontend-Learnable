import { VideoOff, X } from "lucide-react";
import { Button } from "@/shared/ui/primitives";
import type { CameraErrorReason } from "../../machine/types";
import { deviceCheck as t } from "../../strings";
import {
  ActionBar,
  CardHeader,
  FixSteps,
  KeyValueList,
  KeyValueRow,
} from "../CardParts";
import { CameraErrorPreview } from "../CameraPreview";
import { StatusBand } from "../StatusBand";
import type { DeviceCheckApi } from "./types";

export function CameraErrorPhase({ dc }: { dc: DeviceCheckApi }) {
  const c = dc.context;
  const reason = c.errorReason as CameraErrorReason | null;

  return (
    <>
      <CardHeader
        title={t.ui.cameraError.title}
        lead={t.ui.cameraError.lead}
        warn
      />
      <div className="flex flex-col gap-6 px-10 pt-6 pb-8">
        <CameraErrorPreview reason={reason} />
        <KeyValueList>
          <KeyValueRow label={t.ui.cameraError.problemLabel}>
            {reason ? t.cameraReason(reason) : ""}
          </KeyValueRow>
          <KeyValueRow label={t.ui.cameraError.camerasTriedLabel}>
            {c.cameras.length > 0
              ? t.ui.tried(
                  c.cameras.length,
                  c.cameras.length,
                  c.cameras.map((d) => d.label),
                )
              : t.ui.audioError.noneFound}
          </KeyValueRow>
          <KeyValueRow label={t.ui.cameraError.howToFixLabel}>
            <FixSteps steps={t.ui.cameraError.fix} />
          </KeyValueRow>
        </KeyValueList>
      </div>
      <StatusBand
        tone="danger"
        icon={<X className="text-destructive" strokeWidth={2.5} />}
      >
        {t.ui.cameraError.band(c.cameraAttempts)}
      </StatusBand>
      <ActionBar onClick={dc.primary} label={t.ui.cameraError.tryAgain} />
      {/* Hành động phụ (S-4): luôn có, kể cả khi ActionBar được footer TD-04 thay. */}
      <div className="flex justify-center px-10 pb-8">
        <Button variant="outline" size="xl" onClick={dc.skipCamera}>
          <VideoOff aria-hidden />
          {t.ui.cameraError.continueWithout}
        </Button>
      </div>
    </>
  );
}
