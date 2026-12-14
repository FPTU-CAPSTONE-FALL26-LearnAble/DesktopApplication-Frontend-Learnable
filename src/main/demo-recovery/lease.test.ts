// @vitest-environment node
import { expect, it } from "vitest";
import { LEASE_MIN_MS, PRODUCTION_LEASE_MARGIN_MS, PRODUCTION_LEASE_MAX_MS, leaseDuration } from "./lease";

const HOUR = 3_600_000;

it("matches the native watchdog's floor", () => {
  expect(LEASE_MIN_MS).toBe(300_000);
});

it("bounds a lease to the schedule window end plus a fixed margin", () => {
  expect(leaseDuration({ now: 1000, windowEnd: 1000 + 2 * HOUR })).toBe(2 * HOUR + PRODUCTION_LEASE_MARGIN_MS);
  expect(PRODUCTION_LEASE_MARGIN_MS).toBe(600_000);
});

it("never exceeds the maximum, including when no window end is known", () => {
  expect(PRODUCTION_LEASE_MAX_MS).toBe(21_600_000);
  expect(leaseDuration({ now: 0, windowEnd: 100 * HOUR })).toBe(PRODUCTION_LEASE_MAX_MS);
  expect(leaseDuration({ now: 0 })).toBe(PRODUCTION_LEASE_MAX_MS);
});

it("never yields less than the margin when the window already ended or is not a usable number", () => {
  expect(leaseDuration({ now: 5 * HOUR, windowEnd: HOUR })).toBe(PRODUCTION_LEASE_MARGIN_MS);
  expect(leaseDuration({ now: 0, windowEnd: Number.NaN })).toBe(PRODUCTION_LEASE_MAX_MS);
});
