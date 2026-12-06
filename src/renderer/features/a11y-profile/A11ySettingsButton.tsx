import { PersonStanding } from "lucide-react";
import { accessibilityPanel as t } from "@/strings";
import { CONTRAST_THEMES, toContrastTheme } from "@/shared/a11y/contrastTheme";
import { vi } from "@/shared/strings/vi";
import { Button } from "@/shared/ui/primitives/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/shared/ui/primitives/dialog";
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "@/shared/ui/primitives/field";
import { RadioGroup, RadioGroupItem } from "@/shared/ui/primitives/radio-group";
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

function Choices<T extends number>({ legend, name, values, value, label, onChange }: {
  legend: string; name: string; values: readonly T[]; value: T; label: (value: T) => string; onChange: (value: T) => void;
}) {
  return (
    <FieldSet className="gap-3">
      <FieldLegend className="font-semibold">{legend}</FieldLegend>
      <RadioGroup value={String(value)} onValueChange={(next) => onChange(Number(next) as T)}>
        {values.map((choice) => (
          <Field key={choice} orientation="horizontal" className="min-h-11">
            <RadioGroupItem id={`${name}-${choice}`} value={String(choice)} />
            <FieldLabel htmlFor={`${name}-${choice}`} size="exam" className="font-normal">
              {label(choice)}
            </FieldLabel>
          </Field>
        ))}
      </RadioGroup>
    </FieldSet>
  );
}

/**
 * Nút Accessibility ở footer, ngay trước nút chính: cỡ chữ, đọc to (TTS), màu giao diện.
 * Cài đặt áp cho cả app (lib/a11y) và giữ qua lần mở sau.
 */
export function A11ySettingsButton() {
  const textScale = useA11ySettings((s) => s.textScale);
  const readAloud = useA11ySettings((s) => s.readAloud);
  const theme = useA11ySettings((s) => s.theme);
  const zoom = useA11ySettings((s) => s.zoom);
  const speechRate = useA11ySettings((s) => s.speechRate);
  const rates = SPEECH_RATES.includes(speechRate) ? SPEECH_RATES : [...SPEECH_RATES, speechRate].sort((a, b) => a - b);
  const set = a11ySettingsStore.getState().set;

  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="outline" size="xl">
          <PersonStanding aria-hidden data-icon="inline-start" />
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

        <FieldGroup className="gap-6">
          <Choices<TextScale> legend={t.textSize} name="text-scale" values={TEXT_SCALES} value={textScale}
            label={t.scale} onChange={(value) => set({ textScale: value })} />

          <Choices<ZoomLevel> legend={t.zoom} name="zoom" values={ZOOM_LEVELS} value={zoom}
            label={t.zoomLevel} onChange={(value) => set({ zoom: value })} />

          <Field orientation="horizontal" className="min-h-11">
            <FieldContent>
              <FieldLabel htmlFor="read-aloud" size="exam" className="font-semibold">
                {t.readAloud}
              </FieldLabel>
              <FieldDescription id="read-aloud-hint" className="text-base">
                {t.readAloudHint}
              </FieldDescription>
            </FieldContent>
            <Switch
              id="read-aloud"
              checked={readAloud}
              onCheckedChange={(checked) => set({ readAloud: checked })}
              aria-describedby="read-aloud-hint"
            />
          </Field>

          <Choices legend={t.speechRate} name="speech-rate" values={rates} value={speechRate}
            label={t.speechRateValue} onChange={(value) => set({ speechRate: value })} />

          <FieldSet className="gap-3">
            <FieldLegend className="font-semibold">{t.theme}</FieldLegend>
            <RadioGroup value={theme} onValueChange={(next) => set({ theme: toContrastTheme(next) })}>
              {CONTRAST_THEMES.map((choice) => (
                <Field key={choice} orientation="horizontal" className="min-h-11">
                  <RadioGroupItem id={`theme-${choice}`} value={choice} aria-describedby={`theme-${choice}-hint`} />
                  <FieldLabel htmlFor={`theme-${choice}`} size="exam" className="font-normal">
                    {vi.a11ySettings.themes[choice].name}
                  </FieldLabel>
                  <span id={`theme-${choice}-hint`} className="sr-only">{vi.a11ySettings.themes[choice].description}</span>
                </Field>
              ))}
            </RadioGroup>
          </FieldSet>
        </FieldGroup>
      </DialogContent>
    </Dialog>
  );
}
