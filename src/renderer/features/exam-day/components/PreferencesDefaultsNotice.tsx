import { Info } from "lucide-react";
import { usePreferencesNotice } from "@/features/a11y-profile";
import { testDay } from "@/strings";
import { StatusBanner } from "./StatusBanner";

const c = testDay.common;

/**
 * The first screen after sign-in says when the player starts from its defaults instead of the student's preferences:
 * `banner` shows it, `part` describes the heading by it and `speak` adds it to the repeated speech.
 */
export function usePreferencesDefaultsNotice() {
  const shown = usePreferencesNotice((s) => s.usingDefaults);
  return {
    speak: (entry: string) => (shown ? `${entry} ${c.preferencesDefaults}` : entry),
    part: shown ? { id: "preferences-defaults" } : null,
    banner: shown ? <StatusBanner id="preferences-defaults" tone="info" icon={<Info />}>{c.preferencesDefaults}</StatusBanner> : null,
  };
}
