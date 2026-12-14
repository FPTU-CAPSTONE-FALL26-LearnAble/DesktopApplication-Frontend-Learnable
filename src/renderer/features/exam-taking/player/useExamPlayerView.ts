import { useEffect, useState } from "react";
import { a11ySettingsStore, useA11ySettings } from "@/features/a11y-profile";
import type { ContrastOption } from "@/shared/ui/patterns/exam/AssessmentPlayerOptions";
import { TEXT_SCALES, type TextScaleOption } from "@/shared/ui/patterns/exam/AssessmentPlayerTextSizeOptions";

const STORAGE_KEY = "learnable.examPlayerView";

/** Older copies also hold a `contrast`; the settings store moved it into the app theme (version 3) and it is ignored. */
interface StoredView { textScale: TextScaleOption }

function stored(): TextScaleOption | null {
  try {
    const value = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null") as Partial<StoredView> | null;
    if (value && TEXT_SCALES.includes(value.textScale as TextScaleOption)) return value.textScale as TextScaleOption;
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
 * The exam player's Contrast and Text size, chosen in its Options overlay.
 *
 * Contrast is the app's colour theme itself (one of the four the student's account can hold), so a choice made here
 * stays for the rest of the app. Text size is the player's own: it applies to the whole window while the player is
 * open, is kept on this computer for the next exam, and gives the app's text size back on leaving.
 */
export function useExamPlayerView() {
  const contrast = useA11ySettings(s => s.theme);
  const [textScale, setPlayerTextScale] = useState<TextScaleOption>(() => stored() ?? fromAppTextScale());

  useEffect(() => {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify({ textScale } satisfies StoredView)); } catch { /* Still applies for this exam. */ }
    const root = document.documentElement;
    const apply = () => setTextScale(root, textScale);
    apply();
    // Changing any app setting (Read aloud, for one) reapplies the app's text size; the player's choice stays on top.
    const stop = a11ySettingsStore.subscribe(apply);
    return () => {
      stop();
      setTextScale(root, a11ySettingsStore.getState().textScale);
    };
  }, [textScale]);

  return {
    contrast,
    textScale,
    onContrastChange: (theme: ContrastOption) => a11ySettingsStore.getState().set({ theme }),
    onTextScaleChange: setPlayerTextScale,
  };
}
