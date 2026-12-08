import { describe, expect, it } from "vitest";
import { createPresenceTracker } from "./presenceTracker";

const options = { awayAfterMs: 3_000, backAfterSamples: 2, remindEveryMs: 10_000 };

/** Feeds one sample a second from `start`, and returns every change that was not null. */
function feed(tracker: ReturnType<typeof createPresenceTracker>, counts: number[], start = 0) {
  return counts.map((count, i) => [start + i * 1_000, tracker.sample(count, start + i * 1_000)] as const)
    .filter(([, change]) => change !== null);
}

describe("presence tracker", () => {
  it("stays quiet while someone is in frame, and through a short gap", () => {
    const tracker = createPresenceTracker(options);
    expect(feed(tracker, [1, 1, 0, 0, 1, 0, 1, 1])).toEqual([]);
    expect(tracker.away).toBe(false);
  });

  it("says the student is away once the frame stays empty long enough, then reminds", () => {
    const tracker = createPresenceTracker(options);
    // Empty from 1 s: away at 4 s, reminded at 14 s.
    expect(feed(tracker, [1, ...Array<number>(15).fill(0)])).toEqual([[4_000, "away"], [14_000, "remind"]]);
    expect(tracker.away).toBe(true);
  });

  it("clears only after several frames in a row see someone again", () => {
    const tracker = createPresenceTracker(options);
    feed(tracker, [0, 0, 0, 0]);
    expect(tracker.away).toBe(true);
    expect(feed(tracker, [1, 0, 1, 1], 4_000)).toEqual([[7_000, "back"]]);
    expect(tracker.away).toBe(false);
  });

  it("starts the wait again after the student comes back", () => {
    const tracker = createPresenceTracker(options);
    feed(tracker, [0, 0, 0, 0, 1, 1]);
    expect(feed(tracker, [0, 0, 0], 6_000)).toEqual([]);
    expect(feed(tracker, [0], 9_000)).toEqual([[9_000, "away"]]);
  });

  it("treats two people as someone in frame", () => {
    const tracker = createPresenceTracker(options);
    expect(feed(tracker, [2, 2, 2, 2, 2])).toEqual([]);
  });
});
