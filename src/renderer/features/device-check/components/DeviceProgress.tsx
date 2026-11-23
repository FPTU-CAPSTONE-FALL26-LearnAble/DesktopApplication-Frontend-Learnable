import { Check, Lock, TriangleAlert } from "lucide-react";
import { cn } from "@/shared/ui/cn";
import type { Phase } from "../machine/types";
import { deviceCheck as t } from "../strings";

type Mark = "number" | "done" | "warn" | "locked";
interface Item { label: string; n: number; mark: Mark; current: boolean }

/** Where each of the three steps stands in `phase`; an error locks the steps after it. */
function itemsFor(phase: Phase): Item[] {
  const s = t.ui.steps;
  const item = (n: number, label: string, mark: Mark, current = false): Item => ({ n, label, mark, current });
  switch (phase) {
    case "cameraError":
      return [item(1, s.camera, "warn", true), item(2, s.speakers, "locked"), item(3, s.ready, "locked")];
    case "micPrepare":
    case "recording":
    case "playback":
    case "noVoice":
    case "audio":
      return [item(1, s.camera, "done"), item(2, s.speakers, "number", true), item(3, s.ready, "number")];
    case "audioError":
      return [item(1, s.camera, "done"), item(2, s.speakers, "warn", true), item(3, s.ready, "locked")];
    case "done":
      return [item(1, s.camera, "done"), item(2, s.speakers, "done"), item(3, s.ready, "number", true)];
    default: // intro, camera, cameraOk
      return [item(1, s.camera, "number", true), item(2, s.speakers, "number"), item(3, s.ready, "number")];
  }
}

/**
 * Left rail of the device check: Camera · Speakers · Ready. The current step is
 * `aria-current="step"`; finished, failed and locked steps say so in words, the
 * icons are decorative (status never depends on colour alone).
 */
export function DeviceProgress({ phase }: { phase: Phase }) {
  return (
    <ol aria-label={t.ui.progressLabel} className="m-0 flex list-none flex-col gap-1 p-0 text-base">
      {itemsFor(phase).map((item) => (
        <li
          key={item.n}
          aria-current={item.current ? "step" : undefined}
          className={cn(
            "flex items-center gap-3 rounded-[0.625em] px-4 py-3",
            item.current ? "bg-primary/10 font-semibold text-foreground" : "text-muted-foreground",
          )}
        >
          <Marker item={item} />
          <span>
            {item.label}
            {item.mark === "done" ? <span className="sr-only">, {t.ui.stepDone}</span> : null}
            {item.mark === "warn" ? `, ${t.ui.stepProblem}` : null}
            {item.mark === "locked" ? <span className="sr-only">, {t.ui.locked}</span> : null}
          </span>
        </li>
      ))}
    </ol>
  );
}

function Marker({ item }: { item: Item }) {
  const base = "flex size-[1.625em] shrink-0 items-center justify-center rounded-full text-sm";
  switch (item.mark) {
    case "done":
      return (
        <span aria-hidden className={cn(base, "bg-success text-success-foreground")}>
          <Check className="size-[0.875em]" strokeWidth={3} />
        </span>
      );
    case "warn":
      return (
        <span aria-hidden className={cn(base, "bg-destructive/10 text-destructive")}>
          <TriangleAlert className="size-[0.875em]" strokeWidth={2.5} />
        </span>
      );
    case "locked":
      return (
        <span aria-hidden className={cn(base, "border-2 border-border")}>
          <Lock className="size-[0.75em]" />
        </span>
      );
    default:
      return (
        <span
          aria-hidden
          className={cn(base, item.current ? "bg-primary text-primary-foreground" : "border-2 border-border")}
        >
          {item.n}
        </span>
      );
  }
}
