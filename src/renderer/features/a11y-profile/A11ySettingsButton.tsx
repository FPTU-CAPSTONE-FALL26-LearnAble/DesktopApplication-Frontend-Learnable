import { PersonStanding } from "lucide-react";
import { accessibilityPanel as t, readAloudControl } from "@/strings";
import { CONTRAST_THEMES, toContrastTheme } from "@/shared/a11y/contrastTheme";
import { vi } from "@/shared/strings/vi";
import { Button } from "@/shared/ui/primitives/button";
import {
  Dialog,
  DialogContent,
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
import { Slider } from "@/shared/ui/primitives/slider";
import { Switch } from "@/shared/ui/primitives/switch";
import { getLocale } from "@/shared/strings/catalog";
import { cues } from "@/lib/audio/cues";
import { useVietnameseVoiceMissing } from "./services/voices";
import { ACTION_SOUND_STYLES, actionSoundsStore, useActionSounds } from "./store/actionSounds";
import {
  TEXT_SCALES,
  a11ySettingsStore,
  useA11ySettings,
  type TextScale,
} from "./store/a11ySettings";

const MIN_SPEECH_RATE = 0.5;
const MAX_SPEECH_RATE = 2;
const SPEECH_RATE_STEP = 0.25;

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
  const speechRate = useA11ySettings((s) => s.speechRate);
  const minRate = Math.min(MIN_SPEECH_RATE, speechRate);
  const maxRate = Math.max(MAX_SPEECH_RATE, speechRate);
  const set = a11ySettingsStore.getState().set;
  const soundsOn = useActionSounds((s) => s.enabled);
  const soundVolume = Math.round(useActionSounds((s) => s.volume) * 100);
  const soundStyle = useActionSounds((s) => s.style);
  const setSounds = actionSoundsStore.getState().set;
  // The panel is built again when the language changes, so reading it here is enough.
  const noVietnameseVoice = useVietnameseVoiceMissing() && getLocale() === "vi";

  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="outline" size="exam">
          <PersonStanding aria-hidden data-icon="inline-start" />
          {t.open}
        </Button>
      </DialogTrigger>
      <DialogContent
        closeButtonSize="icon-exam"
        aria-describedby={undefined}
        className="max-h-[90vh] overflow-y-auto text-base"
      >
        <DialogHeader className="pr-12">
          <DialogTitle className="text-xl font-semibold">{t.title}</DialogTitle>
        </DialogHeader>

        <FieldGroup className="gap-6">
          <Choices<TextScale> legend={t.textSize} name="text-scale" values={TEXT_SCALES} value={textScale}
            label={t.scale} onChange={(value) => set({ textScale: value })} />

          <Field orientation="horizontal" className="min-h-11">
            <FieldContent>
              <FieldLabel htmlFor="read-aloud" size="exam" className="font-semibold">
                {t.readAloud}
              </FieldLabel>
              <FieldDescription id="read-aloud-hint" className="text-base">
                {t.readAloudHint}
              </FieldDescription>
              {noVietnameseVoice && (
                <FieldDescription id="read-aloud-no-voice" className="text-base font-medium text-foreground">
                  {vi.a11ySettings.noViVoice}
                </FieldDescription>
              )}
            </FieldContent>
            <Switch
              id="read-aloud"
              checked={readAloud}
              onCheckedChange={(checked) => set({ readAloud: checked })}
              aria-describedby={noVietnameseVoice ? "read-aloud-hint read-aloud-no-voice" : "read-aloud-hint"}
              aria-keyshortcuts={readAloudControl.keys}
            />
          </Field>

          <Field className="gap-3">
            <div className="flex items-center justify-between gap-2">
              <FieldLabel id="speech-rate-label" size="exam" className="font-semibold">
                {t.speechRate}
              </FieldLabel>
              <span className="text-base font-medium text-foreground">
                {t.speechRateValue(speechRate)}
              </span>
            </div>
            <Slider
              className="min-h-11"
              min={minRate}
              max={maxRate}
              step={SPEECH_RATE_STEP}
              value={[speechRate]}
              onValueChange={([next]) => {
                if (next !== undefined) set({ speechRate: next });
              }}
              aria-labelledby="speech-rate-label"
              aria-valuetext={t.speechRateValue(speechRate)}
            />
            <div aria-hidden="true" className="flex justify-between text-sm text-muted-foreground">
              <span>{`${minRate.toFixed(1)}x`}</span>
              <span>{`${maxRate.toFixed(1)}x`}</span>
            </div>
          </Field>

          <Field orientation="horizontal" className="min-h-11">
            <FieldContent>
              <FieldLabel htmlFor="action-sounds" size="exam" className="font-semibold">
                {t.actionSounds}
              </FieldLabel>
              <FieldDescription id="action-sounds-hint" className="text-base">
                {t.actionSoundsHint}
              </FieldDescription>
            </FieldContent>
            <Switch
              id="action-sounds"
              checked={soundsOn}
              onCheckedChange={(checked) => {
                setSounds({ enabled: checked });
                if (checked) cues.play("select");
              }}
              aria-describedby="action-sounds-hint"
            />
          </Field>

          {soundsOn && <>
            <Field className="gap-3">
              <div className="flex items-center justify-between gap-2">
                <FieldLabel id="action-sound-volume-label" size="exam" className="font-semibold">
                  {t.actionSoundVolume}
                </FieldLabel>
                <span className="text-base font-medium text-foreground">{t.actionSoundVolumeValue(soundVolume)}</span>
              </div>
              <Slider
                className="min-h-11"
                min={10}
                max={100}
                step={10}
                value={[soundVolume]}
                onValueChange={([next]) => {
                  if (next !== undefined) setSounds({ volume: next / 100 });
                }}
                onValueCommit={() => cues.play("select")}
                aria-labelledby="action-sound-volume-label"
                aria-valuetext={t.actionSoundVolumeValue(soundVolume)}
              />
            </Field>

            <FieldSet className="gap-3">
              <FieldLegend className="font-semibold">{t.actionSoundStyle}</FieldLegend>
              <RadioGroup value={soundStyle} onValueChange={(next) => {
                const style = ACTION_SOUND_STYLES.find((choice) => choice === next);
                if (!style) return;
                setSounds({ style });
                cues.play("flag");
              }}>
                {ACTION_SOUND_STYLES.map((choice) => (
                  <Field key={choice} orientation="horizontal" className="min-h-11">
                    <RadioGroupItem id={`sound-style-${choice}`} value={choice} />
                    <FieldLabel htmlFor={`sound-style-${choice}`} size="exam" className="font-normal">
                      {t.actionSoundStyles[choice]}
                    </FieldLabel>
                  </Field>
                ))}
              </RadioGroup>
            </FieldSet>
          </>}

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
