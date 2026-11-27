import { useState, type ReactNode } from "react";
import { PersonStanding } from "lucide-react";
import { accessibilityPanel as t } from "@/strings";
import { Button } from "@/shared/ui/primitives/button";
import { Kbd } from "@/shared/ui/primitives/kbd";
import { useKeymap } from "@/lib/keymap/useKeymap";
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
import { Separator } from "@/shared/ui/primitives/separator";
import { Switch } from "@/shared/ui/primitives/switch";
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

/**
 * One setting with a few values, shown as a row of chips that wraps at large text sizes.
 * It is still a radio group, so a screen reader announces "1 of 4" and arrow keys move between values.
 */
function Choices<T extends number>({ legend, name, values, value, label, onChange }: {
  legend: string; name: string; values: readonly T[]; value: T; label: (value: T) => ReactNode; onChange: (value: T) => void;
}) {
  return (
    <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
      <legend className="mb-2 font-semibold">{legend}</legend>
      <RadioGroup className="flex flex-wrap gap-2" value={String(value)} onValueChange={(next) => onChange(Number(next) as T)}>
        {values.map((choice) => (
          <Label
            key={choice}
            htmlFor={`${name}-${choice}`}
            className="min-h-11 cursor-pointer gap-3 rounded-lg border border-input px-3 text-base leading-snug font-normal has-data-[state=checked]:border-primary has-data-[state=checked]:bg-primary/10 has-data-[state=checked]:font-semibold has-focus-visible:ring-3 has-focus-visible:ring-ring/50"
          >
            <RadioGroupItem id={`${name}-${choice}`} value={String(choice)} />
            {label(choice)}
          </Label>
        ))}
      </RadioGroup>
    </fieldset>
  );
}

/** An on/off setting: the label (and optional hint) on the left, the switch at the end of the row. */
function Toggle({ id, label, hint, checked, onChange }: {
  id: string; label: string; hint?: string; checked: boolean; onChange: (checked: boolean) => void;
}) {
  return (
    <div className="flex items-start justify-between gap-6">
      <div className="flex flex-col gap-1">
        <Label htmlFor={id} className="min-h-11 cursor-pointer text-base leading-snug font-semibold">{label}</Label>
        {hint && <p id={`${id}-hint`} className="m-0 text-muted-foreground">{hint}</p>}
      </div>
      <div className="flex min-h-11 items-center">
        <Switch id={id} checked={checked} onCheckedChange={onChange} aria-describedby={hint ? `${id}-hint` : undefined} />
      </div>
    </div>
  );
}

/**
 * Nút Accessibility ở footer, ngay trước nút chính: cỡ chữ, đọc to (TTS), giao diện tối. Ctrl+6 opens it too.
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
  const [open, setOpen] = useState(false);
  useKeymap((action) => { if (action.kind === "settings") setOpen(true); });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {/* Kbd (2em) is taller than the text: keep the button 3.5em high, like the footer's main button. */}
        <Button variant="outline" size="xl" className="max-h-[3.5em]" aria-keyshortcuts="Control+6">
          <PersonStanding aria-hidden />
          {t.open}
          <Kbd size="exam" aria-hidden>{t.openKeys}</Kbd>
        </Button>
      </DialogTrigger>
      {/* Header stays put; only the settings scroll when text is very large. */}
      <DialogContent className="max-h-[90vh] grid-rows-[auto_minmax(0,1fr)] text-base sm:max-w-2xl">
        <DialogHeader className="pr-10">
          <DialogTitle className="text-xl font-semibold">{t.title}</DialogTitle>
          <DialogDescription className="text-base">
            {t.description}
          </DialogDescription>
        </DialogHeader>

        <div className="-mx-6 flex flex-col gap-6 overflow-y-auto px-6 pb-1">
          <section aria-labelledby="a11y-display" className="flex flex-col gap-5">
            <h3 id="a11y-display" className="m-0 text-lg font-semibold">{t.display}</h3>

            <Choices<TextScale> legend={t.textSize} name="text-scale" values={TEXT_SCALES} value={textScale}
              label={t.scale} onChange={(value) => set({ textScale: value })} />

            <Choices<ZoomLevel> legend={t.zoom} name="zoom" values={ZOOM_LEVELS} value={zoom}
              label={t.zoomLevel} onChange={(value) => set({ zoom: value })} />

            <Toggle id="dark-theme" label={t.dark} checked={dark} onChange={(checked) => set({ dark: checked })} />
          </section>

          <Separator />

          <div className="flex flex-col gap-5">
            <Toggle id="read-aloud" label={t.readAloud} hint={t.readAloudHint} checked={readAloud}
              onChange={(checked) => set({ readAloud: checked })} />

            {/* Speed only matters while the app is reading aloud, so it appears once that is on. */}
            {readAloud && (
              <Choices legend={t.speechRate} name="speech-rate" values={rates} value={speechRate}
                label={(rate) => (
                  <>
                    <span aria-hidden>{t.speechRateShort(rate)}</span>
                    <span className="sr-only">{t.speechRateValue(rate)}</span>
                  </>
                )}
                onChange={(value) => set({ speechRate: value })} />
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
