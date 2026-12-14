/**
 * Decides, from a stream of person counts, when the student has left the camera frame (MSG16) and when another person
 * has appeared in it, and when each is over. Pure and clock-free so it can be tested without a camera: the caller
 * passes each sample's time.
 *
 * A face detector misses a face now and then (a glance at the keyboard, a hand over the face) and can see one for a
 * moment where there is none, so one frame is never enough: a condition must hold for a while before the student is
 * told, and must be over for a few samples in a row before the warning clears.
 */
export type PresenceCondition =
  /** No one in frame. */
  | "away"
  /** More than one person in frame. */
  | "crowded";

export interface PresenceChange {
  condition: PresenceCondition;
  /** start: tell the student. remind: it still holds, say it again. clear: it is over. */
  change: "start" | "remind" | "clear";
}

export interface PresenceTrackerOptions {
  /** How long the frame must stay empty before the student is told. */
  awayAfterMs?: number;
  /** How long a second person must stay in frame before the student is told. */
  crowdedAfterMs?: number;
  /** How many samples in a row must show the condition is over before its warning clears. */
  clearAfterSamples?: number;
  /** How often a warning is repeated while its condition holds. */
  remindEveryMs?: number;
}

export const PRESENCE_DEFAULTS = { awayAfterMs: 5_000, crowdedAfterMs: 3_000, clearAfterSamples: 2, remindEveryMs: 30_000 } as const;

export interface PresenceTracker {
  /** Feeds one sample: how many people the camera saw at `now` (ms). Returns what changed, in order. */
  sample(persons: number, now: number): PresenceChange[];
  readonly away: boolean;
  readonly crowded: boolean;
}

/** One condition: when it has held long enough, when to say it again, and when it is over. */
function createSpell(startAfterMs: number, clearAfterSamples: number, remindEveryMs: number) {
  let active = false;
  let since: number | null = null;
  let overInARow = 0;
  let lastToldAt = 0;
  return {
    get active() {
      return active;
    },
    sample(holds: boolean, now: number): PresenceChange["change"] | null {
      if (!holds) {
        since = null;
        if (!active) return null;
        overInARow += 1;
        if (overInARow < clearAfterSamples) return null;
        active = false;
        overInARow = 0;
        return "clear";
      }
      overInARow = 0;
      if (!active) {
        since ??= now;
        if (now - since < startAfterMs) return null;
        active = true;
        lastToldAt = now;
        return "start";
      }
      if (now - lastToldAt < remindEveryMs) return null;
      lastToldAt = now;
      return "remind";
    },
  };
}

export function createPresenceTracker(options: PresenceTrackerOptions = {}): PresenceTracker {
  const { awayAfterMs, crowdedAfterMs, clearAfterSamples, remindEveryMs } = { ...PRESENCE_DEFAULTS, ...options };
  const away = createSpell(awayAfterMs, clearAfterSamples, remindEveryMs);
  const crowded = createSpell(crowdedAfterMs, clearAfterSamples, remindEveryMs);

  return {
    get away() {
      return away.active;
    },
    get crowded() {
      return crowded.active;
    },
    sample(persons, now) {
      const changes: PresenceChange[] = [];
      const awayChange = away.sample(persons === 0, now);
      const crowdedChange = crowded.sample(persons > 1, now);
      if (awayChange) changes.push({ condition: "away", change: awayChange });
      if (crowdedChange) changes.push({ condition: "crowded", change: crowdedChange });
      // Clearing is reported first, so a frame that goes straight from empty to crowded is said in order.
      return [...changes.filter(c => c.change === "clear"), ...changes.filter(c => c.change !== "clear")];
    },
  };
}
