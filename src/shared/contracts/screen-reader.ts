/**
 * Whether a screen reader (Narrator, NVDA, JAWS) is running. Main asks Windows first (the screen reader flag those
 * readers set) and falls back to Chromium's own accessibility flag, which also turns on for other tools that read the
 * screen. The renderer only reads it: Read aloud uses it to warn about two voices and to stay quiet at start-up.
 */
export interface ScreenReaderApi {
  active(): Promise<boolean>;
  /** Called with each change. Returns the function that stops listening. */
  onChange(listener: (active: boolean) => void): () => void;
}

export const SCREEN_READER_IPC = {
  state: "screen-reader:state",
  changed: "screen-reader:changed",
  subscribe: "screen-reader:subscribe",
  unsubscribe: "screen-reader:unsubscribe",
} as const;
