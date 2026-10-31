import { describe, expect, it } from "vitest";
import { createServerClock } from "./serverClock";

describe("serverClock", () => {
  it("starts with no offset", () => {
    const clock = createServerClock(() => 1_000);
    expect(clock.offsetMs()).toBe(0);
    expect(clock.now()).toBe(1_000);
  });

  it("measures the offset against the middle of the request", () => {
    let local = 10_000;
    const clock = createServerClock(() => local);
    // Request 10_000 → 10_200 (local); server answered "15_100" → mid-point 10_100.
    clock.sync(new Date(15_100).toISOString(), 10_000, 10_200);
    expect(clock.offsetMs()).toBe(5_000);
    local = 20_000;
    expect(clock.now()).toBe(25_000);
  });

  it("ignores an unreadable server time", () => {
    const clock = createServerClock(() => 0);
    clock.sync("not a date", 0, 0);
    expect(clock.offsetMs()).toBe(0);
  });
  it("keeps synchronized time advancing when the local wall clock moves backwards", () => {
    let local = 10_200, elapsed = 100;
    const clock = createServerClock(() => local, () => elapsed);
    clock.sync(new Date(15_100).toISOString(), 10_000, 10_200);
    expect(clock.now()).toBe(15_200);
    local = -100_000; elapsed = 1100;
    expect(clock.now()).toBe(16_200);
  });
});
