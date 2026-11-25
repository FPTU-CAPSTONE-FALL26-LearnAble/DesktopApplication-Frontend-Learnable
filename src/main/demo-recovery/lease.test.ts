// @vitest-environment node
import { expect, it } from "vitest";
import { DEMO_LEASE_MS, PRODUCTION_LEASE_MARGIN_MS, PRODUCTION_LEASE_MAX_MS, developmentLeaseMs, leaseDuration } from "./lease";

const HOUR = 3_600_000;

it("keeps the five-minute cap for the demo whatever the schedule says", () => {
  expect(DEMO_LEASE_MS).toBe(300_000);
  expect(leaseDuration({ profile: "demo", now: 0, windowEnd: 10 * HOUR })).toBe(300_000);
});

it("bounds a production lease to the schedule window end plus a fixed margin", () => {
  expect(leaseDuration({ profile: "student-owned", now: 1000, windowEnd: 1000 + 2 * HOUR })).toBe(2 * HOUR + PRODUCTION_LEASE_MARGIN_MS);
  expect(PRODUCTION_LEASE_MARGIN_MS).toBe(600_000);
});

it("never exceeds the production maximum, including when no window end is known", () => {
  expect(PRODUCTION_LEASE_MAX_MS).toBe(21_600_000);
  expect(leaseDuration({ profile: "student-owned", now: 0, windowEnd: 100 * HOUR })).toBe(PRODUCTION_LEASE_MAX_MS);
  expect(leaseDuration({ profile: "student-owned", now: 0 })).toBe(PRODUCTION_LEASE_MAX_MS);
});

it("never yields less than the margin when the window already ended or is not a usable number", () => {
  expect(leaseDuration({ profile: "student-owned", now: 5 * HOUR, windowEnd: HOUR })).toBe(PRODUCTION_LEASE_MARGIN_MS);
  expect(leaseDuration({ profile: "student-owned", now: 0, windowEnd: Number.NaN })).toBe(PRODUCTION_LEASE_MAX_MS);
});

it("lets a development build ask for a whole-minute lease between the demo cap and the ceiling", () => {
  expect(developmentLeaseMs("")).toBe(DEMO_LEASE_MS);
  expect(developmentLeaseMs("5")).toBe(DEMO_LEASE_MS);
  expect(developmentLeaseMs(" 120 ")).toBe(7_200_000);
  expect(developmentLeaseMs("360")).toBe(PRODUCTION_LEASE_MAX_MS);
});

it.each(["4", "361", "0", "-10", "1.5", "two hours", "120m"])("refuses a development lease of %j", minutes => {
  expect(developmentLeaseMs(minutes)).toBeNull();
});
