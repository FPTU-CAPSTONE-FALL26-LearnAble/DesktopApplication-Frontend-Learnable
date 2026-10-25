import { Info, Play } from "lucide-react";
import { Button, Kbd, Progress } from "@/shared/ui/primitives";
import { deviceCheck as t } from "../../strings";
import { CardHeader } from "../CardParts";
import { DeviceSelectRow } from "../DeviceSelectRow";
import { StatusBand } from "../StatusBand";
import type { DeviceCheckApi } from "./types";

export function AudioPhase({ dc }: { dc: DeviceCheckApi }) {
  const c = dc.context;

  return (
    <>
      <CardHeader title={t.ui.audio.title} lead={t.ui.audio.lead} />
      <div className="flex flex-col gap-5 px-10 pt-7 pb-9">
        <DeviceSelectRow
          label={t.ui.audio.outputLabel}
          devices={c.outputs}
          index={c.outputIndex}
          defaultSuffix={t.ui.device.systemDefault}
          onSelect={dc.selectOutput}
          onPrev={dc.prevDevice}
          onNext={dc.nextDevice}
        />

        <div className="flex items-center gap-[1.25em] rounded-xl bg-secondary p-[1.25em]">
          <Button
            variant="outline"
            size="icon-xl"
            onClick={dc.repeat}
            aria-label={t.ui.audio.play}
            aria-keyshortcuts="Control+5"
            className="rounded-full"
          >
            <Play aria-hidden className="fill-current" />
          </Button>
          <div className="flex flex-1 flex-col gap-2.5">
            <span className="text-base font-semibold">
              {t.ui.audio.playing(c.outputsTried.length + 1)}
            </span>
            {/* TODO(FFCB): nối tiến độ phát thật từ audio port — hiện là giá trị tĩnh. */}
            <Progress
              value={40}
              aria-label={t.ui.audio.playing(c.outputsTried.length + 1)}
              className="h-2"
            />
          </div>
        </div>

        <div className="flex flex-wrap justify-center gap-3">
          <Button size="xl" onClick={dc.heard} aria-keyshortcuts="Control+1">
            {t.ui.audio.yes}
            <Kbd
              size="exam"
              aria-hidden
              className="bg-background text-foreground"
            >
              Ctrl + 1
            </Kbd>
          </Button>
          <Button
            size="xl"
            variant="outline"
            onClick={dc.notHeard}
            aria-keyshortcuts="Control+2"
          >
            {t.ui.audio.no}
            <Kbd size="exam" aria-hidden>
              Ctrl + 2
            </Kbd>
          </Button>
        </div>
      </div>
      <StatusBand icon={<Info />}>{t.ui.audio.band}</StatusBand>
    </>
  );
}
