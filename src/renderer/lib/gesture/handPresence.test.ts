import { describe, expect, it } from "vitest";
import { createHandPresenceTracker } from "./handPresence";

describe("createHandPresenceTracker", () => {
  it("stays active while a hand is periodically seen", () => {
    const track = createHandPresenceTracker({ noHandTimeoutMs: 5000, occludedTimeoutMs: 2000 });
    expect(track({ handVisible: false, occluded: false, now: 0 })).toBe(false);
    expect(track({ handVisible: false, occluded: false, now: 4000 })).toBe(false);
    expect(track({ handVisible: true, occluded: false, now: 4500 })).toBe(false);
    expect(track({ handVisible: false, occluded: false, now: 9000 })).toBe(false);
  });

  it("triggers once after no hand is detected for noHandTimeoutMs", () => {
    const track = createHandPresenceTracker({ noHandTimeoutMs: 5000, occludedTimeoutMs: 2000 });
    expect(track({ handVisible: true, occluded: false, now: 1000 })).toBe(false);
    expect(track({ handVisible: false, occluded: false, now: 5999 })).toBe(false);
    expect(track({ handVisible: false, occluded: false, now: 6000 })).toBe(true);
    expect(track({ handVisible: false, occluded: false, now: 12000 })).toBe(false);
  });

  it("triggers faster when the camera lens is covered/occluded", () => {
    const track = createHandPresenceTracker({ noHandTimeoutMs: 5000, occludedTimeoutMs: 2000 });
    expect(track({ handVisible: true, occluded: false, now: 0 })).toBe(false);
    expect(track({ handVisible: false, occluded: true, now: 1000 })).toBe(false);
    expect(track({ handVisible: false, occluded: true, now: 2999 })).toBe(false);
    expect(track({ handVisible: false, occluded: true, now: 3000 })).toBe(true);
    expect(track({ handVisible: false, occluded: true, now: 5000 })).toBe(false);
  });

  it("resets the occlusion timer if the camera clears before occludedTimeoutMs", () => {
    const track = createHandPresenceTracker({ noHandTimeoutMs: 5000, occludedTimeoutMs: 2000 });
    expect(track({ handVisible: true, occluded: false, now: 0 })).toBe(false);
    expect(track({ handVisible: false, occluded: true, now: 500 })).toBe(false);
    expect(track({ handVisible: true, occluded: false, now: 2000 })).toBe(false);
    expect(track({ handVisible: false, occluded: true, now: 2500 })).toBe(false);
    expect(track({ handVisible: false, occluded: true, now: 4499 })).toBe(false);
    expect(track({ handVisible: false, occluded: true, now: 4500 })).toBe(true);
  });
});
