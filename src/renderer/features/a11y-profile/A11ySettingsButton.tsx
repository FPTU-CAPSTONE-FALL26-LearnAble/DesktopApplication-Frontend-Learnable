import { PersonStanding } from "lucide-react";
import { Button } from "@/shared/ui/primitives/button";
import { Checkbox } from "@/shared/ui/primitives/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/shared/ui/primitives/dialog";
import { Label } from "@/shared/ui/primitives/label";
import { RadioGroup, RadioGroupItem } from "@/shared/ui/primitives/radio-group";
import {
  TEXT_SCALES,
  ZOOM_LEVELS,
  a11ySettingsStore,
  useA11ySettings,
  type TextScale,
  type ZoomLevel,
} from "./store/a11ySettings";

/** Offered reading speeds; a speed from the student's preferences is offered too when it is not one of these. */
const SPEECH_RATES = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];

const t = {
  open: "Accessibility",
  title: "Accessibility",
  description: "Changes apply right away and are kept on this computer.",
  textSize: "Text size",
  scale: (n: number) => (n === 100 ? "100% (default)" : `${n}%`),
  readAloud: "Read aloud",
  readAloudHint:
    "Speaks screen messages with the computer voice. Leave this off if you use NVDA or Narrator, or you will hear everything twice.",
  dark: "Dark theme",
  zoom: "Zoom",
  zoomLevel: (n: number) => (n === 100 ? "100% (default)" : `${n}%`),
  speechRate: "Reading speed",
  speechRateValue: (rate: number) => (rate === 1 ? "Normal speed (default)" : `${rate} times normal speed`),
};

function Choices<T extends number>({ legend, name, values, value, label, onChange }: {
  legend: string; name: string; values: readonly T[]; value: T; label: (value: T) => string; onChange: (value: T) => void;
}) {
  return (
    <fieldset className="m-0 flex flex-col gap-3 border-0 p-0">
      <legend className="mb-3 font-semibold">{legend}</legend>
      <RadioGroup value={String(value)} onValueChange={(next) => onChange(Number(next) as T)}>
        {values.map((choice) => (
          <div key={choice} className="flex min-h-11 items-center gap-3">
            <RadioGroupItem id={`${name}-${choice}`} value={String(choice)} />
            <Label htmlFor={`${name}-${choice}`} className="text-base">{label(choice)}</Label>
          </div>
        ))}
      </RadioGroup>
    </fieldset>
  );
}

/**
 * Nút Accessibility ở góc phải đầu màn: cỡ chữ, đọc to (TTS), giao diện tối.
 * Cài đặt áp cho cả app (lib/a11y) và giữ qua lần mở sau.
 */
export function A11ySettingsButton() {
  const textScale = useA11ySettings((s) => s.textScale);
  const readAloud = useA11ySettings((s) => s.readAloud);
  const dark = useA11ySettings((s) => s.dark);
  const zoom = useA11ySettings((s) => s.zoom);
  const speechRate = useA11ySettings((s) => s.speechRate);
  const rates = SPEECH_RATES.includes(speechRate) ? SPEECH_RATES : [...SPEECH_RATES, speechRate].sort((a, b) => a - b);
  const set = a11ySettingsStore.getState().set;

  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button
          variant="ghost"
          size="xl"
          className="flex h-auto flex-col items-center justify-center gap-[0.25em] px-[0.5em] pt-[1em] pb-[0.75em]"
        >
          <PersonStanding aria-hidden className="size-[1.5em]!" />
          {t.open}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto text-base">
        <DialogHeader>
          <DialogTitle className="text-xl font-semibold">{t.title}</DialogTitle>
          <DialogDescription className="text-base">
            {t.description}
          </DialogDescription>
        </DialogHeader>

        <Choices<TextScale> legend={t.textSize} name="text-scale" values={TEXT_SCALES} value={textScale}
          label={t.scale} onChange={(value) => set({ textScale: value })} />

        <Choices<ZoomLevel> legend={t.zoom} name="zoom" values={ZOOM_LEVELS} value={zoom}
          label={t.zoomLevel} onChange={(value) => set({ zoom: value })} />

        <div className="grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-1">
          <Checkbox
            id="read-aloud"
            checked={readAloud}
            onCheckedChange={(checked) => set({ readAloud: checked === true })}
            aria-describedby="read-aloud-hint"
          />
          <Label
            htmlFor="read-aloud"
            className="min-h-11 text-base font-semibold"
          >
            {t.readAloud}
          </Label>
          <p
            id="read-aloud-hint"
            className="col-start-2 m-0 text-muted-foreground"
          >
            {t.readAloudHint}
          </p>
        </div>

        <Choices legend={t.speechRate} name="speech-rate" values={rates} value={speechRate}
          label={t.speechRateValue} onChange={(value) => set({ speechRate: value })} />

        <div className="flex items-center gap-3">
          <Checkbox
            id="dark-theme"
            checked={dark}
            onCheckedChange={(checked) => set({ dark: checked === true })}
          />
          <Label
            htmlFor="dark-theme"
            className="min-h-11 text-base font-semibold"
          >
            {t.dark}
          </Label>
        </div>
      </DialogContent>
    </Dialog>
  );
}
