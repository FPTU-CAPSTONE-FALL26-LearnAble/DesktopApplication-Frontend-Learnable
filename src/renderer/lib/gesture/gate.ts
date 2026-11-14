import type { GestureAction, GestureSettings, RecognizedGesture } from "@shared/domain/gestures";

/**
 * Decides, frame by frame, when a recognised gesture acts. `gesture` is the exam service's gesture code of the frame's
 * top result (or any other name, or null for no hand); it counts only at or above the confidence threshold. A gesture
 * acts once it has been held for the hold duration, at least the cooldown after the previous action and, when release
 * is required, only after the hand has left the gesture that last acted. Returns the action, or null.
 */
export function createGestureGate(settings: GestureSettings) {
  let held: { gesture: string; since: number } | null = null;
  let lastActedAt = -Infinity;
  let latched: string | null = null;
  return (gesture: string | null, score: number, now: number): GestureAction | null => {
    const seen = gesture !== null && score >= settings.minScore ? gesture : null;
    if (seen !== latched) latched = null;
    if (seen === null) { held = null; return null; }
    if (held?.gesture !== seen) held = { gesture: seen, since: now };
    const action = Object.hasOwn(settings.bindings, seen) ? settings.bindings[seen as RecognizedGesture] : undefined;
    if (!action || now - held.since < settings.holdMs || now - lastActedAt < settings.cooldownMs) return null;
    if (settings.requireRelease && latched === seen) return null;
    lastActedAt = now;
    latched = seen;
    held = { gesture: seen, since: now };
    return action;
  };
}
