/**
 * Gestures the desktop recognizer can produce, by the exam service's gesture code. The exam service also lists
 * THREE_FINGERS, FOUR_FINGERS and PINCH, which the recognizer cannot produce yet.
 */
export type RecognizedGesture = "OPEN_PALM" | "CLOSED_FIST" | "THUMB_UP" | "THUMB_DOWN" | "TWO_FINGERS" | "ONE_FINGER";

/**
 * What a gesture does in the exam player: move to the next or previous question, select option A–D of the current
 * question, read what has focus aloud, or (built-in settings only) cycle to the current question's next option.
 */
export type GestureAction = "next" | "prev" | "confirm" | "optionA" | "optionB" | "optionC" | "optionD" | "read";

/** How gesture input behaves for an exam. Keyboard input is available whatever these say. */
export interface GestureSettings {
  /** False: gesture input is not offered and the device check does not ask for it. */
  enabled: boolean;
  /** Lowest recognizer confidence (0–1) that counts as the gesture. */
  minScore: number;
  /** How long the gesture must be held before it acts. */
  holdMs: number;
  /** Shortest time between two actions. */
  cooldownMs: number;
  /** The hand must leave a gesture before that gesture can act again. */
  requireRelease: boolean;
  /** The action of each usable binding; a gesture without one does nothing. */
  bindings: Partial<Record<RecognizedGesture, GestureAction>>;
}

/** An enabled binding the desktop ignores: it cannot recognise the gesture, or the player has no such action. */
export interface IgnoredGestureBinding {
  gestureCode: string;
  actionCode: string;
  /** "reserved": the gesture already has a fixed job (the closed fist held to submit the exam). */
  reason: "gesture" | "action" | "reserved";
}

/**
 * BR-19: a closed fist held steadily for five seconds asks to submit the whole exam (it opens the submit confirmation,
 * MSG17). The fist is reserved for this, so no binding may give it another action.
 */
export const SUBMIT_HOLD_GESTURE: RecognizedGesture = "CLOSED_FIST";
export const SUBMIT_HOLD_MS = 5_000;

/** The gesture settings in force for an exam and what the device check tells the student about them. */
export interface GestureSetup {
  settings: GestureSettings;
  /** "defaults": the university's configuration could not be read and the built-in settings are in use. */
  source: "configured" | "defaults";
  /** The configuration's version; null for the built-in settings or when the exam service did not say. */
  version: number | null;
  ignored: IgnoredGestureBinding[];
}

/** The desktop's built-in gesture behaviour, used when the university's configuration cannot be read. */
export const DEFAULT_GESTURE_SETTINGS: GestureSettings = {
  enabled: true,
  minScore: 0.7,
  holdMs: 0,
  cooldownMs: 1200,
  requireRelease: false,
  bindings: { OPEN_PALM: "next", THUMB_DOWN: "prev", THUMB_UP: "confirm" },
};
