import { useEffect } from "react";
import { announce } from "@/shared/a11y/announcer";
import { watchScreenReader } from "@/api/screenReader";
import { readAloudControl as t } from "@/strings";
import { a11ySettingsStore } from "./store/a11ySettings";
import { speakNow, toggleReadAloudPause } from "./services/readAloud";

/** The part of a KeyboardEvent the matcher reads. */
export interface ReadAloudKey {
  code: string;
  altKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
  metaKey: boolean;
  /** AltGr, which Windows reports as Ctrl+Alt, types a character. */
  altGraph?: boolean;
}

/** Alt+R by physical key, whatever the keyboard layout. Not Alt+Shift (switches the input language) or AltGr. */
export const isReadAloudShortcut = (key: ReadAloudKey): boolean =>
  key.code === "KeyR" && key.altKey && !key.ctrlKey && !key.shiftKey && !key.metaKey && !key.altGraph;

/** Alt+P by physical key: pauses or resumes the active Read aloud speech without turning Read aloud off. */
export const isReadAloudPauseShortcut = (key: ReadAloudKey): boolean =>
  key.code === "KeyP" && key.altKey && !key.ctrlKey && !key.shiftKey && !key.metaKey && !key.altGraph;

/**
 * Turns Read aloud on or off and says so. On: the message goes through the announcer, which Read aloud now speaks.
 * Off: Read aloud no longer speaks, so the computer voice says it once itself; a screen reader hears the announcer.
 */
export function setReadAloud(on: boolean, { speakOff = true }: { speakOff?: boolean } = {}): void {
  a11ySettingsStore.getState().set({ readAloud: on });
  announce(on ? t.turnedOn : t.turnedOff);
  if (!on && speakOff) speakNow(t.turnedOff);
}

/**
 * Alt+R turns Read aloud on or off on every screen, and Alt+P pauses or resumes the active Read aloud speech.
 * Heard after the page: a student's own shortcut (FR-52) on the same keys takes the press first and keeps it.
 * A held key changes it once.
 */
export function startReadAloudShortcut(): () => void {
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.defaultPrevented) return;
    const key: ReadAloudKey = {
      code: event.code, altKey: event.altKey, ctrlKey: event.ctrlKey, shiftKey: event.shiftKey, metaKey: event.metaKey,
      altGraph: event.getModifierState?.("AltGraph"),
    };
    if (isReadAloudShortcut(key)) {
      event.preventDefault();
      if (!event.repeat) setReadAloud(!a11ySettingsStore.getState().readAloud);
      return;
    }
    if (isReadAloudPauseShortcut(key)) {
      const synth = typeof window !== "undefined" ? window.speechSynthesis : undefined;
      if (a11ySettingsStore.getState().readAloud || synth?.speaking || synth?.paused) {
        event.preventDefault();
        if (!event.repeat) toggleReadAloudPause();
      }
    }
  };
  window.addEventListener("keydown", onKeyDown);
  return () => window.removeEventListener("keydown", onKeyDown);
}

/** Said once per launch at most. */
let hinted = false;

/** For tests: a new launch. */
export const _resetStartHint = () => { hinted = false; };

/**
 * On the first screen, says once how to turn on Read aloud, so a student who cannot see the screen and runs no screen
 * reader can find it. Quiet when a screen reader runs (its user does not need it, and would hear two voices) or Read
 * aloud is already on. Waits `delayMs` so main's screen reader check has answered.
 */
export function useReadAloudStartHint(delayMs = 3000, watch: typeof watchScreenReader = watchScreenReader): void {
  useEffect(() => {
    if (hinted) return;
    let reader = false;
    const stop = watch((active) => { reader = active; if (active) hinted = true; });
    const timer = setTimeout(() => {
      if (hinted || reader || a11ySettingsStore.getState().readAloud) return;
      hinted = true;
      speakNow(t.startHint);
    }, delayMs);
    return () => { clearTimeout(timer); stop(); };
  }, [delayMs, watch]);
}
