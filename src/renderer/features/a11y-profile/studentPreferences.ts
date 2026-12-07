import { create } from "zustand";
import { readStudentPreferences } from "@/api/preferences";
import {
  DEFAULT_A11Y_SETTINGS, SPEECH_RATE, TEXT_SCALES, ZOOM_LEVELS, type A11ySettings, type ContrastTheme,
} from "@shared/domain/accessibility";
import type { StudentPreferences } from "@shared/contracts/preferences";
import { a11ySettingsStore } from "./store/a11ySettings";

/** One theme per value of the Backend's `ContrastTheme`, matching what the web app saves for the same choice. */
const THEMES: Record<StudentPreferences["contrastTheme"], ContrastTheme> = {
  Default: "default",
  Dark: "dark",
  HighContrast: "yellow",
  Light: "white",
};

/** The player's body text is 16px; a profile's font size is read as a scale of it. */
const PLAYER_FONT_SIZE = 16;
/** Sign-in waits no longer than this for the preferences; entry is never blocked by them. */
const READ_TIMEOUT_MS = 5000;

const nearest = <T extends number>(steps: readonly T[], value: number): T =>
  steps.reduce((best, step) => (Math.abs(step - value) < Math.abs(best - value) ? step : best));

/** Starting player settings from a student's preferences, clamped to what the player supports. */
export function playerSettingsFrom(preferences: StudentPreferences): A11ySettings {
  return {
    textScale: nearest(TEXT_SCALES, (preferences.fontSize / PLAYER_FONT_SIZE) * 100),
    zoom: nearest(ZOOM_LEVELS, preferences.zoomPercent),
    speechRate: Math.min(SPEECH_RATE.max, Math.max(SPEECH_RATE.min, preferences.speechRate)),
    theme: THEMES[preferences.contrastTheme],
    readAloud: preferences.audioFeedbackEnabled,
  };
}

function settingsChanged(prev: A11ySettings, next: A11ySettings): boolean {
  return (
    prev.textScale !== next.textScale ||
    prev.zoom !== next.zoom ||
    prev.speechRate !== next.speechRate ||
    prev.theme !== next.theme ||
    prev.readAloud !== next.readAloud
  );
}

/** Whether the player started from defaults (read failed) or applied changed account preferences on sign-in. */
export const usePreferencesNotice = create<{ usingDefaults: boolean; synced: boolean }>(() => ({
  usingDefaults: false,
  synced: false,
}));

/**
 * Reads the signed-in student's preferences once and makes them the player's starting settings. Called only after a
 * fresh sign-in, never during an attempt. Any failure (no profile, unreachable, not understood, too slow) starts the
 * player from its defaults and raises the notice; it never throws.
 */
export async function startFromStudentPreferences(): Promise<void> {
  const previous = a11ySettingsStore.getState();
  let settings: A11ySettings;
  try {
    settings = playerSettingsFrom(await readStudentPreferences(AbortSignal.timeout(READ_TIMEOUT_MS)));
  } catch {
    a11ySettingsStore.getState().set(DEFAULT_A11Y_SETTINGS);
    usePreferencesNotice.setState({ usingDefaults: true, synced: false });
    return;
  }
  a11ySettingsStore.getState().set(settings);
  usePreferencesNotice.setState({ usingDefaults: false, synced: settingsChanged(previous, settings) });
}
