import { describe, expect, it } from "vitest";
import { createPresenceTracker, type PresenceChange } from "./presenceTracker";

const options = { awayAfterMs: 3_000, crowdedAfterMs: 2_000, clearAfterSamples: 2, remindEveryMs: 10_000 };

/** Feeds one sample a second from `start`, and returns every change with its time. */
function feed(tracker: ReturnType<typeof createPresenceTracker>, counts: number[], start = 0) {
  return counts.flatMap((count, i) => tracker.sample(count, start + i * 1_000)
    .map((change): [number, PresenceChange] => [start + i * 1_000, change]));
}
const at = (ms: number, condition: PresenceChange["condition"], change: PresenceChange["change"]) =>
  [ms, { condition, change }];

describe("presence tracker: out of frame", () => {
  it("stays quiet while one person is in frame, and through a short gap", () => {
    const tracker = createPresenceTracker(options);
    expect(feed(tracker, [1, 1, 0, 0, 1, 0, 1, 1])).toEqual([]);
    expect(tracker.away).toBe(false);
  });

  it("says the student is away once the frame stays empty long enough, then reminds", () => {
    const tracker = createPresenceTracker(options);
    // Empty from 1 s: away at 4 s, reminded at 14 s.
    expect(feed(tracker, [1, ...Array<number>(15).fill(0)])).toEqual([at(4_000, "away", "start"), at(14_000, "away", "remind")]);
    expect(tracker.away).toBe(true);
  });

  it("clears only after several frames in a row see someone again", () => {
    const tracker = createPresenceTracker(options);
    feed(tracker, [0, 0, 0, 0]);
    expect(tracker.away).toBe(true);
    expect(feed(tracker, [1, 0, 1, 1], 4_000)).toEqual([at(7_000, "away", "clear")]);
    expect(tracker.away).toBe(false);
  });

  it("starts the wait again after the student comes back", () => {
    const tracker = createPresenceTracker(options);
    feed(tracker, [0, 0, 0, 0, 1, 1]);
    expect(feed(tracker, [0, 0, 0], 6_000)).toEqual([]);
    expect(feed(tracker, [0], 9_000)).toEqual([at(9_000, "away", "start")]);
  });
});

describe("presence tracker: another person", () => {
  it("ignores a second face seen for a moment", () => {
    const tracker = createPresenceTracker(options);
    expect(feed(tracker, [1, 2, 1, 2, 2, 1])).toEqual([]);
    expect(tracker.crowded).toBe(false);
  });

  it("warns once a second person stays in frame, reminds, and clears when they leave", () => {
    const tracker = createPresenceTracker(options);
    expect(feed(tracker, [1, 2, 3, 2, ...Array<number>(10).fill(2), 1, 1])).toEqual([
      at(3_000, "crowded", "start"), at(13_000, "crowded", "remind"), at(15_000, "crowded", "clear"),
    ]);
    expect(tracker.crowded).toBe(false);
  });

  it("does not count someone in frame as away, nor an empty frame as crowded", () => {
    const tracker = createPresenceTracker(options);
    feed(tracker, [2, 2, 2]);
    expect(tracker.crowded).toBe(true);
    expect(tracker.away).toBe(false);
    // Everyone leaves: crowded clears after two samples, away starts after three seconds.
    expect(feed(tracker, [0, 0, 0, 0], 3_000)).toEqual([at(4_000, "crowded", "clear"), at(6_000, "away", "start")]);
  });

  it("reports a clear before a start in the same sample", () => {
    const tracker = createPresenceTracker({ ...options, crowdedAfterMs: 0, clearAfterSamples: 1 });
    feed(tracker, [0, 0, 0, 0]);
    expect(tracker.sample(2, 4_000)).toEqual([{ condition: "away", change: "clear" }, { condition: "crowded", change: "start" }]);
  });
});
