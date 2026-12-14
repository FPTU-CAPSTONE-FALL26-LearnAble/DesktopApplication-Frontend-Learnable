import type { ScreenReaderApi } from "@shared/contracts/screen-reader";

/**
 * Calls `listener` with whether a screen reader runs, once main answers and again on each change. A change heard
 * before the first answer arrives wins over it. Outside the desktop app it cannot be known and is never reported.
 * Returns the function that stops listening.
 */
export function watchScreenReader(listener: (active: boolean) => void, api: ScreenReaderApi | undefined = window.learnable?.screenReader): () => void {
  if (!api) return () => {};
  let stopped = false, changed = false;
  const off = api.onChange((active) => { changed = true; if (!stopped) listener(active); });
  api.active().then((active) => { if (!stopped && !changed) listener(active); }, () => { /* Unknown counts as none. */ });
  return () => { stopped = true; off(); };
}
