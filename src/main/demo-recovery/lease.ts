/** Absolute restriction-lease limits. The watchdog enforces the same numbers independently of main. */
/** Shortest lease the native watchdog accepts. */
export const LEASE_MIN_MS = 300_000;
/** Time after the schedule window ends before the independent release fires; the backend still decides the outcome. */
export const PRODUCTION_LEASE_MARGIN_MS = 600_000;
/** Hard ceiling for any lease, also compiled into the watchdog. */
export const PRODUCTION_LEASE_MAX_MS = 21_600_000;

/**
 * Length of the one immutable lease for a session, the same in development and packaged builds: until the schedule
 * window ends plus a margin, never beyond the ceiling and never under the margin. With no known window end it is the
 * ceiling.
 */
export function leaseDuration(input: { now: number; windowEnd?: number }): number {
  if (typeof input.windowEnd !== "number" || !Number.isFinite(input.windowEnd)) return PRODUCTION_LEASE_MAX_MS;
  const wanted = input.windowEnd - input.now + PRODUCTION_LEASE_MARGIN_MS;
  return Math.min(PRODUCTION_LEASE_MAX_MS, Math.max(PRODUCTION_LEASE_MARGIN_MS, wanted));
}
