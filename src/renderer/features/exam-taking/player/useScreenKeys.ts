import { useEffect, useRef } from "react";
import { announce } from "@/shared/a11y/announcer";
import { timeLeftLine } from "./screenSummary";

/** Ctrl+T (T for time): says how long is left, whether or not the clock is shown. */
export const TIME_KEY = { ctrl: true, alt: false, shift: false, meta: false, code: "KeyT" } as const;

/** A key the student pressed with exactly these modifiers, taken from the page once acted on; a held key acts once. */
function useKey(enabled: boolean, matches: (event: KeyboardEvent) => boolean, onPress: () => void) {
  const latest = useRef(onPress);
  latest.current = onPress;
  useEffect(() => {
    if (!enabled) return;
    const onKeyDown = (event: KeyboardEvent) => {
      // The student's own shortcuts (FR-52) take a key first and win.
      if (event.defaultPrevented || !matches(event)) return;
      event.preventDefault();
      if (!event.repeat) latest.current();
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [enabled]);
}

/**
 * Ctrl+5 (with or without Shift) where no question is open: says the screen's summary line. On a question, the
 * question's audio owns Ctrl+5 instead. Said through the announcer, so a screen reader or Read aloud speaks it.
 */
export function useSummaryKey({ enabled, summary }: { enabled: boolean; summary: () => string }) {
  useKey(enabled, event => event.ctrlKey && !event.altKey && !event.metaKey && event.code === "Digit5",
    () => announce(summary()));
}

/** Ctrl+T during the attempt: "About 34 minutes left." `remainingMs` is read when the key is pressed. */
export function useTimeLeftKey({ enabled, remainingMs }: { enabled: boolean; remainingMs: () => number }) {
  useKey(enabled, event => event.ctrlKey === TIME_KEY.ctrl && event.altKey === TIME_KEY.alt && event.shiftKey === TIME_KEY.shift
    && event.metaKey === TIME_KEY.meta && event.code === TIME_KEY.code,
  () => announce(timeLeftLine(remainingMs())));
}
