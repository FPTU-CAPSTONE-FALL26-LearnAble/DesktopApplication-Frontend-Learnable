import type { GestureAction, GestureFrame } from "@/lib/gesture/recognizer";

/** Gesture input adds to the keyboard; it never replaces it. */
export type InputMode = "keyboard" | "gesture";

/** What the development preview shows: the latest frame and the latest action. Written per frame, read on a timer. */
export interface GestureDebug {
  frame: GestureFrame | null;
  /** Frames recognised so far, for the frame rate. */
  frames: number;
  lastAction: { action: GestureAction; gesture: string; at: number } | null;
}

/** Development builds show the preview (not in tests); VITE_GESTURE_PREVIEW=false turns it off. */
export const GESTURE_PREVIEW = import.meta.env.DEV && import.meta.env.MODE !== "test" && import.meta.env.VITE_GESTURE_PREVIEW !== "false";
