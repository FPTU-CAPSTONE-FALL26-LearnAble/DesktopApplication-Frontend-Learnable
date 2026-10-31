import { useA11ySettings } from "@/features/a11y-profile";
import { TEXT_SCALES, type TextScale } from "@shared/domain/accessibility";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/shared/ui/primitives/dialog";
import { RadioGroup, RadioGroupItem } from "@/shared/ui/primitives/radio-group";
import { Label } from "@/shared/ui/primitives/label";

export function ExamPlayerSettings({ setting, onClose }: { setting: "contrast" | "textSize" | null; onClose: () => void }) {
  const textScale = useA11ySettings((s) => s.textScale);
  const dark = useA11ySettings((s) => s.dark);
  const set = useA11ySettings((s) => s.set);
  const choices = setting === "textSize"
    ? TEXT_SCALES.map((scale) => ({ value: String(scale), label: `${scale}%` }))
    : [{ value: "light", label: "Light theme" }, { value: "dark", label: "Dark theme" }];
  return <Dialog open={setting !== null} onOpenChange={(open) => { if (!open) onClose(); }}>
    <DialogContent onCloseAutoFocus={(event) => {
      event.preventDefault(); document.querySelector<HTMLButtonElement>("[data-player-options]")?.focus();
    }}>
      <DialogTitle>{setting === "textSize" ? "Text size" : "Contrast and appearance"}</DialogTitle>
      <DialogDescription>Changes apply immediately and are kept on this computer.</DialogDescription>
      <RadioGroup
        aria-label={setting === "textSize" ? "Text size" : "Theme"}
        value={setting === "textSize" ? String(textScale) : dark ? "dark" : "light"}
        onValueChange={(value) => {
          if (setting === "textSize" && TEXT_SCALES.includes(Number(value) as TextScale)) set({ textScale: Number(value) as TextScale });
          if (setting === "contrast") set({ dark: value === "dark" });
        }}
      >
        {choices.map((choice) => <div key={choice.value} className="flex min-h-11 items-center gap-3">
          <RadioGroupItem id={`exam-setting-${choice.value}`} value={choice.value} />
          <Label htmlFor={`exam-setting-${choice.value}`}>{choice.label}</Label>
        </div>)}
      </RadioGroup>
    </DialogContent>
  </Dialog>;
}
