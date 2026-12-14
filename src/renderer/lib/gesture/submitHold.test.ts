import { describe, expect, it } from "vitest";
import { createSubmitHold, type SubmitHoldEvent } from "./submitHold";

/** Feeds one frame every 100 ms: [gesture, from ms, to ms (exclusive)]. Returns the events with their times. */
function run(spans: [string | null, number, number][], score = 0.9) {
  const hold = createSubmitHold({ minScore: 0.7 });
  const events: [SubmitHoldEvent, number][] = [];
  for (const [gesture, from, to] of spans) {
    for (let now = from; now < to; now += 100) {
      const event = hold(gesture, score, now);
      if (event) events.push([event, now]);
    }
  }
  return events;
}

describe("createSubmitHold (TC-F03-02)", () => {
  it("does nothing when the fist opens after 2 seconds", () => {
    expect(run([["CLOSED_FIST", 0, 2000], ["OPEN_PALM", 2000, 4000]])).toEqual([["start", 0], ["cancel", 2300]]);
  });

  it("completes once the fist has been held for 5 seconds, and only once while it stays closed", () => {
    expect(run([["CLOSED_FIST", 0, 9000]])).toEqual([["start", 0], ["complete", 5000]]);
  });

  it("needs the hand to leave the fist before another hold can start", () => {
    expect(run([["CLOSED_FIST", 0, 5100], [null, 5100, 6000], ["CLOSED_FIST", 6000, 11100]]))
      .toEqual([["start", 0], ["complete", 5000], ["start", 6000], ["complete", 11000]]);
  });

  it("keeps the hold through a brief loss of the hand", () => {
    expect(run([["CLOSED_FIST", 0, 2000], [null, 2000, 2200], ["CLOSED_FIST", 2200, 5100]])).toEqual([["start", 0], ["complete", 5000]]);
  });

  it("ignores a fist below the confidence threshold and other gestures", () => {
    expect(run([["CLOSED_FIST", 0, 6000]], 0.5)).toEqual([]);
    expect(run([["THUMB_UP", 0, 6000]])).toEqual([]);
  });
});
