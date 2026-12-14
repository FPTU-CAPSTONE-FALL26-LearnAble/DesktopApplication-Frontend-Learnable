import { useEffect, useRef } from "react";

/** Alt+G by physical key, whatever the keyboard layout. Not Alt+Shift (switches the input language) or AltGr. */
export const isGestureKey = (event: Pick<KeyboardEvent, "code" | "altKey" | "ctrlKey" | "shiftKey" | "metaKey"> & { getModifierState?: (key: string) => boolean }) =>
  event.code === "KeyG" && event.altKey && !event.ctrlKey && !event.shiftKey && !event.metaKey && !event.getModifierState?.("AltGraph");

/**
 * Alt+G during a live attempt: switches gesture input on or off, the keyboard twin of the Gesture input button (UC-13:
 * after falling back to the keyboard, a student who cannot see or reach the button turns gestures back on). A held key
 * acts once. `yieldsTo` lets a student's own shortcut on the same keys win.
 */
export function useGestureKey({ enabled, onPress, yieldsTo }: { enabled: boolean; onPress: () => void; yieldsTo?: (event: KeyboardEvent) => boolean }) {
  const latest = useRef(onPress);
  latest.current = onPress;
  const yields = useRef(yieldsTo);
  yields.current = yieldsTo;
  useEffect(() => {
    if (!enabled) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (!isGestureKey(event) || yields.current?.(event)) return;
      event.preventDefault();
      event.stopPropagation();
      if (!event.repeat) latest.current();
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [enabled]);
}
