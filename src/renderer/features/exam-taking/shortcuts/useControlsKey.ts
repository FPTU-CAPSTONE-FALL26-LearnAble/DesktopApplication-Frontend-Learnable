import { useEffect, useRef } from "react";

/**
 * F1 during a live attempt: one press opens Options on Keyboard and gestures, the next closes it. F1 alone, with no
 * modifier; a held key acts once. Students cannot bind F-keys to their own shortcuts, so it never takes one of theirs.
 */
export function useControlsKey({ enabled, onPress }: { enabled: boolean; onPress: () => void }) {
  const latest = useRef(onPress);
  latest.current = onPress;
  useEffect(() => {
    if (!enabled) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.code !== "F1" || event.ctrlKey || event.altKey || event.shiftKey || event.metaKey) return;
      event.preventDefault();
      event.stopPropagation();
      if (!event.repeat) latest.current();
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [enabled]);
}
