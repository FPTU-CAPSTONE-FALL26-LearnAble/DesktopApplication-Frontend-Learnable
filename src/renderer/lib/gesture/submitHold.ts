import { SUBMIT_HOLD_GESTURE, SUBMIT_HOLD_MS } from "@shared/domain/gestures";

/** What a frame did to the hold: it began, it ended early, or it lasted the full time. */
export type SubmitHoldEvent = "start" | "cancel" | "complete";

/**
 * A frame or two without the fist (the recognizer briefly losing the hand) does not end the hold. Longer than this and
 * the student has let go.
 */
export const SUBMIT_HOLD_GRACE_MS = 300;

/**
 * BR-19, frame by frame: a closed fist at or above the confidence threshold starts the hold; held for `holdMs` it
 * completes once, and the hand must leave the fist before another hold can start. Returns the frame's event, or null.
 */
export function createSubmitHold({ minScore, holdMs = SUBMIT_HOLD_MS, graceMs = SUBMIT_HOLD_GRACE_MS }: {
  minScore: number;
  holdMs?: number;
  graceMs?: number;
}) {
  let since: number | null = null;
  let lastSeen = -Infinity;
  let spent = false;
  return (gesture: string | null, score: number, now: number): SubmitHoldEvent | null => {
    const fist = gesture === SUBMIT_HOLD_GESTURE && score >= minScore;
    if (!fist) {
      if (now - lastSeen <= graceMs) return null;
      spent = false;
      if (since === null) return null;
      since = null;
      return "cancel";
    }
    lastSeen = now;
    if (spent) return null;
    if (since === null) { since = now; return "start"; }
    if (now - since < holdMs) return null;
    since = null;
    spent = true;
    return "complete";
  };
}
