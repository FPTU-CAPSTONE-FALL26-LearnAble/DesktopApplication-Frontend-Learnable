import type { GestureConfiguration } from "@shared/contracts/gestureConfiguration";
import {
  DEFAULT_GESTURE_SETTINGS, SUBMIT_HOLD_GESTURE, type GestureAction, type GestureSettings, type GestureSetup, type IgnoredGestureBinding,
  type RecognizedGesture,
} from "@shared/domain/gestures";

const RECOGNIZED: readonly string[] = [
  "OPEN_PALM", "CLOSED_FIST", "THUMB_UP", "THUMB_DOWN", "TWO_FINGERS", "ONE_FINGER",
] satisfies RecognizedGesture[];

/** Exam service action codes the player offers. Activation and audio playback have no player equivalent yet. */
const ACTIONS: Readonly<Record<string, GestureAction>> = {
  NEXT_ITEM: "next",
  PREVIOUS_ITEM: "prev",
  TOGGLE_OPTION_A: "optionA",
  TOGGLE_OPTION_B: "optionB",
  TOGGLE_OPTION_C: "optionC",
  TOGGLE_OPTION_D: "optionD",
  READ_FOCUSED_CONTENT: "read",
};

/** The built-in settings, in force when the university's configuration could not be read. */
export const DEFAULT_GESTURE_SETUP: GestureSetup = { settings: DEFAULT_GESTURE_SETTINGS, source: "defaults", version: null, ignored: [] };

/**
 * The gesture settings a university's configuration gives the desktop. Disabled bindings, and every binding while the
 * configuration is disabled, do nothing and are not reported. An enabled binding the desktop cannot honour is ignored
 * and listed so the device check can tell the student.
 */
export function gestureSetupFrom(configuration: GestureConfiguration): GestureSetup {
  const bindings: GestureSettings["bindings"] = {};
  const ignored: IgnoredGestureBinding[] = [];
  if (configuration.isEnabled) {
    for (const { gestureCode, actionCode, isEnabled } of configuration.bindings) {
      if (!isEnabled) continue;
      const action = ACTIONS[actionCode];
      if (!RECOGNIZED.includes(gestureCode)) ignored.push({ gestureCode, actionCode, reason: "gesture" });
      else if (gestureCode === SUBMIT_HOLD_GESTURE) ignored.push({ gestureCode, actionCode, reason: "reserved" });
      else if (!action) ignored.push({ gestureCode, actionCode, reason: "action" });
      else bindings[gestureCode as RecognizedGesture] = action;
    }
  }
  return {
    source: "configured",
    version: configuration.version ?? null,
    ignored,
    settings: {
      // Gesture input with nothing it can do is not offered.
      enabled: configuration.isEnabled && Object.keys(bindings).length > 0,
      minScore: configuration.confidenceThreshold,
      holdMs: configuration.holdDurationMs,
      cooldownMs: configuration.cooldownMs,
      requireRelease: configuration.requireRelease,
      bindings,
    },
  };
}
