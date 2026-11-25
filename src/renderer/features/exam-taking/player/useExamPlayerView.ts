import { useEffect, useState } from "react";
import { a11ySettingsStore } from "@/features/a11y-profile";
import type { ContrastOption } from "@/shared/ui/patterns/exam/AssessmentPlayerOptions";
import { TEXT_SCALES, type TextScaleOption } from "@/shared/ui/patterns/exam/AssessmentPlayerTextSizeOptions";

const STORAGE_KEY = "learnable.examPlayerView";
const CONTRASTS: readonly ContrastOption[] = ["default", "inverted", "yellowOnBlack"];

export interface ExamPlayerView { contrast: ContrastOption; textScale: TextScaleOption }

function stored(): ExamPlayerView | null {
  try {
    const value = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null") as Partial<ExamPlayerView> | null;
    if (value && CONTRASTS.includes(value.contrast as ContrastOption) && TEXT_SCALES.includes(value.textScale as TextScaleOption)) {
      return { contrast: value.contrast as ContrastOption, textScale: value.textScale as TextScaleOption };
    }
  } catch { /* A damaged or unreadable copy counts as nothing chosen yet. */ }
  return null;
}

/** The player's sizes differ from the app's; start from the largest that does not exceed the student's app text size. */
function fromAppTextScale(): TextScaleOption {
  const app = a11ySettingsStore.getState().textScale;
  return [...TEXT_SCALES].reverse().find(scale => scale <= app) ?? 100;
}

function setTextScale(root: HTMLElement, percent: number) {
  if (percent === 100) root.style.removeProperty("--text-scale");
  else root.style.setProperty("--text-scale", String(percent / 100));
}

/**
 * The exam player's own Contrast and Text size, chosen in its Options overlay. They apply to the whole window while
 * the player is open, are kept on this computer for the next exam, and give the app's own settings back on leaving.
 */
export function useExamPlayerView() {
  const [view, setView] = useState<ExamPlayerView>(() => stored() ?? { contrast: "default", textScale: fromAppTextScale() });

  useEffect(() => {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(view)); } catch { /* Still applies for this exam. */ }
    const root = document.documentElement;
    const apply = () => {
      if (view.contrast === "default") delete root.dataset.contrast;
      else root.dataset.contrast = view.contrast;
      setTextScale(root, view.textScale);
    };
    apply();
    // Changing any app setting (Read aloud, for one) reapplies the app's text size; the player's choice stays on top.
    const stop = a11ySettingsStore.subscribe(apply);
    return () => {
      stop();
      delete root.dataset.contrast;
      setTextScale(root, a11ySettingsStore.getState().textScale);
    };
  }, [view]);

  return {
    contrast: view.contrast,
    textScale: view.textScale,
    onContrastChange: (contrast: ContrastOption) => setView(current => ({ ...current, contrast })),
    onTextScaleChange: (textScale: TextScaleOption) => setView(current => ({ ...current, textScale })),
  };
}
