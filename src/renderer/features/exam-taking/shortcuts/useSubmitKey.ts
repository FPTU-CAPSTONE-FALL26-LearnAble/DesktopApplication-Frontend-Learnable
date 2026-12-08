import { useEffect, useRef } from "react";

/**
 * Ctrl+Shift+Enter during a live attempt: first press opens the submit confirmation dialog (MSG17), second press
 * confirms submission. A held key acts once.
 */
export function useSubmitKey({ enabled, onPress }: { enabled: boolean; onPress: () => void }) {
  const latest = useRef(onPress);
  latest.current = onPress;
  useEffect(() => {
    if (!enabled) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.code !== "Enter" || !event.ctrlKey || !event.shiftKey || event.altKey || event.metaKey) return;
      event.preventDefault();
      event.stopPropagation();
      if (!event.repeat) latest.current();
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [enabled]);
}
