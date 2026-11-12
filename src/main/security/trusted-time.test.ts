import { expect, it } from "vitest";
import { createTrustedClock } from "./trusted-time";

function setup() {
  const t = { wall: 1000, mono: 1000 };
  return { t, clock: createTrustedClock({ wallNow: () => t.wall, monotonicNow: () => t.mono }) };
}
it("has no time until anchored and advances with monotonic time", () => {
  const { t, clock } = setup();
  expect(clock.now()).toBeNull();
  clock.anchor(50_000);
  t.mono += 10_000; t.wall += 10_000;
  expect(clock.now()).toBe(60_000);
});
it("tolerates slow honest drift across a long interval but drops the anchor on a jump", () => {
  const { t, clock } = setup();
  clock.anchor(0);
  for (let i = 0; i < 100; i++) { t.mono += 60_000; t.wall += 60_000 + 100; expect(clock.now()).not.toBeNull(); }
  t.wall += 3_600_000;
  expect(clock.now()).toBeNull();
});
it("rejects replayed older service time even after the anchor is lost", () => {
  const { t, clock } = setup();
  clock.anchor(100_000);
  t.mono += 60_000; t.wall += 60_000;
  expect(clock.now()).toBe(160_000);
  t.wall -= 3_600_000;
  expect(clock.now()).toBeNull();
  expect(clock.anchor(100_000)).toBe(false);
  expect(clock.anchor(160_000)).toBe(true);
});
