import { announce } from "@/shared/a11y/announcer";
import { cues } from "@/lib/audio/cues";
import { language } from "@/strings";
import { localeStore, otherLocale, type Locale } from "./localeStore";

/** The part of a KeyboardEvent the matcher reads. */
export interface LanguageKey {
  code: string;
  altKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
  metaKey: boolean;
  /** AltGr, which Windows reports as Ctrl+Alt, types a character. */
  altGraph?: boolean;
}

/** Alt+L by physical key, whatever the keyboard layout, as on the web app. Not Alt+Shift (switches the input language). */
export const isLanguageShortcut = (key: LanguageKey): boolean =>
  key.code === "KeyL" && key.altKey && !key.ctrlKey && !key.shiftKey && !key.metaKey && !key.altGraph;

/**
 * Switches to `locale`. While the exam is under way the language is locked: nothing changes and the student hears
 * why, with the warning sound.
 */
export function chooseLocale(locale: Locale): boolean {
  if (localeStore.getState().choose(locale)) return true;
  announce(language.locked);
  cues.play("warning");
  return false;
}

/**
 * Alt+L switches between English and Tiếng Việt on every screen. Heard after the page: a student's own shortcut
 * (FR-52) on the same keys takes the press first and keeps it. A held key switches once.
 */
export function startLanguageShortcut(): () => void {
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.defaultPrevented) return;
    const key: LanguageKey = {
      code: event.code, altKey: event.altKey, ctrlKey: event.ctrlKey, shiftKey: event.shiftKey, metaKey: event.metaKey,
      altGraph: event.getModifierState?.("AltGraph"),
    };
    if (!isLanguageShortcut(key)) return;
    event.preventDefault();
    if (!event.repeat) chooseLocale(otherLocale(localeStore.getState().locale));
  };
  window.addEventListener("keydown", onKeyDown);
  return () => window.removeEventListener("keydown", onKeyDown);
}
