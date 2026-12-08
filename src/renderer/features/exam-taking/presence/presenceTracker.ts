/**
 * Decides, from a stream of person counts, when the student has left the camera frame and when they are back (MSG16).
 * Pure and clock-free so it can be tested without a camera: the caller passes each sample's time.
 *
 * A face detector misses a face now and then (a glance at the keyboard, a hand over the face), so one empty frame is
 * never enough: the frame must stay empty for `awayAfterMs` before the student is told. Coming back needs a few frames
 * in a row with someone in them, so one stray detection does not clear the warning.
 */
export type PresenceChange =
  /** The frame has been empty long enough: tell the student to return. */
  | "away"
  /** Still out of frame: say it again. */
  | "remind"
  /** Back in frame after being told to return. */
  | "back";

export interface PresenceTrackerOptions {
  /** How long the frame must stay empty before the student is told. */
  awayAfterMs?: number;
  /** How many samples in a row must see someone before the warning clears. */
  backAfterSamples?: number;
  /** How often the message is repeated while the student stays out of frame. */
  remindEveryMs?: number;
}

export const PRESENCE_DEFAULTS = { awayAfterMs: 5_000, backAfterSamples: 2, remindEveryMs: 30_000 } as const;

export interface PresenceTracker {
  /** Feeds one sample: how many people the camera saw at `now` (ms). Returns what changed, if anything. */
  sample(persons: number, now: number): PresenceChange | null;
  readonly away: boolean;
}

export function createPresenceTracker(options: PresenceTrackerOptions = {}): PresenceTracker {
  const { awayAfterMs, backAfterSamples, remindEveryMs } = { ...PRESENCE_DEFAULTS, ...options };
  let away = false;
  let emptySince: number | null = null;
  let seenInARow = 0;
  let lastToldAt = 0;

  return {
    get away() {
      return away;
    },
    sample(persons, now) {
      if (persons > 0) {
        emptySince = null;
        if (!away) return null;
        seenInARow += 1;
        if (seenInARow < backAfterSamples) return null;
        away = false;
        seenInARow = 0;
        return "back";
      }
      seenInARow = 0;
      if (!away) {
        emptySince ??= now;
        if (now - emptySince < awayAfterMs) return null;
        away = true;
        lastToldAt = now;
        return "away";
      }
      if (now - lastToldAt < remindEveryMs) return null;
      lastToldAt = now;
      return "remind";
    },
  };
}
