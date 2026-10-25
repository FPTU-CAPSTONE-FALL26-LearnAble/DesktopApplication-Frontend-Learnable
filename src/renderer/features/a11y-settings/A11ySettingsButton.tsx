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
  a11ySettingsStore,
  useA11ySettings,
  type TextScale,
} from "@/lib/a11y/a11ySettings";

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
};

/**
 * Nút Accessibility ở góc phải đầu màn: cỡ chữ, đọc to (TTS), giao diện tối.
 * Cài đặt áp cho cả app (lib/a11y) và giữ qua lần mở sau.
 */
export function A11ySettingsButton() {
  const textScale = useA11ySettings((s) => s.textScale);
  const readAloud = useA11ySettings((s) => s.readAloud);
  const dark = useA11ySettings((s) => s.dark);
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
      <DialogContent className="text-base">
        <DialogHeader>
          <DialogTitle className="text-xl font-semibold">{t.title}</DialogTitle>
          <DialogDescription className="text-base">
            {t.description}
          </DialogDescription>
        </DialogHeader>

        <fieldset className="m-0 flex flex-col gap-3 border-0 p-0">
          <legend className="mb-3 font-semibold">{t.textSize}</legend>
          <RadioGroup
            value={String(textScale)}
            onValueChange={(value) =>
              set({ textScale: Number(value) as TextScale })
            }
          >
            {TEXT_SCALES.map((scale) => (
              <div key={scale} className="flex min-h-11 items-center gap-3">
                <RadioGroupItem
                  id={`text-scale-${scale}`}
                  value={String(scale)}
                />
                <Label htmlFor={`text-scale-${scale}`} className="text-base">
                  {t.scale(scale)}
                </Label>
              </div>
            ))}
          </RadioGroup>
        </fieldset>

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
