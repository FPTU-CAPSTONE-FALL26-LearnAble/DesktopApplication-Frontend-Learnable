import { cn } from "@/shared/ui/cn";
import { deviceCheck as t } from "@/strings";

const LEVEL_SEGMENTS = 24;
const OK_THRESHOLD = 0.28;
const LOUD_THRESHOLD = 0.85;

type LevelZone = "quiet" | "ok" | "loud";

function levelZone(level: number): LevelZone {
  if (level >= LOUD_THRESHOLD) return "loud";
  if (level >= OK_THRESHOLD) return "ok";
  return "quiet";
}

/** Keys, not words: the words are read when the meter renders, in the interface language of the moment. */
const zoneText = {
  quiet: "levelQuiet",
  ok: "levelOk",
  loud: "levelLoud",
} as const satisfies Record<LevelZone, keyof typeof t.ui.mic>;

const zoneBarColor: Record<LevelZone, string> = {
  quiet: "bg-yellow-500 dark:bg-yellow-400",
  ok: "bg-green-600 dark:bg-green-500",
  loud: "bg-destructive",
};

/**
 * Segmented microphone input level meter with zone label ("Too quiet" / "OK" / "Too loud").
 * Uses both text and color so level feedback never relies on color alone (WCAG 1.4.1).
 */
export function MicLevelMeter({ level }: { level: number }) {
  const clamped = Math.max(0, Math.min(1, level));
  const lit = Math.round(clamped * LEVEL_SEGMENTS);
  const zone = levelZone(clamped);
  const label = t.ui.mic[zoneText[zone]];

  return (
    <div
      role="meter"
      aria-label={t.ui.mic.inputLevel}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(clamped * 100)}
      aria-valuetext={label}
      className="flex flex-col gap-2"
    >
      <p className="m-0 text-base font-medium text-foreground">
        {t.ui.mic.inputLevel}: {label}
      </p>
      <div aria-hidden="true" className="flex h-9 items-stretch gap-1">
        {Array.from({ length: LEVEL_SEGMENTS }, (_, index) => (
          <span
            key={index}
            className={cn(
              "flex-1",
              index < lit ? zoneBarColor[zone] : "bg-muted",
            )}
          />
        ))}
      </div>
    </div>
  );
}
