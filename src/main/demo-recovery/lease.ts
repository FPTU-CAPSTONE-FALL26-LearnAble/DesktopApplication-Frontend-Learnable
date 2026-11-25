/** Absolute restriction-lease limits. The watchdog enforces the same numbers independently of main. */
export const DEMO_LEASE_MS = 300_000;
/** Time after the schedule window ends before the independent release fires; the backend still decides the outcome. */
export const PRODUCTION_LEASE_MARGIN_MS = 600_000;
/** Hard ceiling for any production lease, also compiled into the watchdog. */
export const PRODUCTION_LEASE_MAX_MS = 21_600_000;
/** Longest silence from a healthy main process and renderer before the watchdog recovers. */
export const UNHEALTHY_MAIN_MS = 10_000;

/**
 * A development build's lease length from `VITE_DEV_LEASE_MINUTES`: whole minutes from 5 to 360, so a demo session can
 * run as long as a real exam. Unset keeps the five-minute demo lease. Any other value is refused (null), and the caller
 * keeps the demo lease. Packaged builds never read it.
 */
export function developmentLeaseMs(minutes: string): number | null {
  if (minutes.trim() === "") return DEMO_LEASE_MS;
  if (!/^\d+$/.test(minutes.trim())) return null;
  const ms = Number(minutes) * 60_000;
  return ms >= DEMO_LEASE_MS && ms <= PRODUCTION_LEASE_MAX_MS ? ms : null;
}

/**
 * Length of the one immutable lease for a session. The demo is always five minutes; a production session lasts until
 * the schedule window ends plus a margin, never beyond the ceiling and never under the margin.
 */
export function leaseDuration(input: { profile: "demo" | "student-owned"; now: number; windowEnd?: number }): number {
  if (input.profile === "demo") return DEMO_LEASE_MS;
  if (typeof input.windowEnd !== "number" || !Number.isFinite(input.windowEnd)) return PRODUCTION_LEASE_MAX_MS;
  const wanted = input.windowEnd - input.now + PRODUCTION_LEASE_MARGIN_MS;
  return Math.min(PRODUCTION_LEASE_MAX_MS, Math.max(PRODUCTION_LEASE_MARGIN_MS, wanted));
}
