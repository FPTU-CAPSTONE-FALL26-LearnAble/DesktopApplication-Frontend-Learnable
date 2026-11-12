/**
 * Trusted service time anchored to monotonic elapsed time. The wall clock only detects
 * tampering or suspension; it never supplies time. Losing the anchor (restart, clock change,
 * implausible elapsed time) requires fresh signed service time before time-limited authority.
 * Drift is judged per observed interval so slow, honest clock drift does not drop the anchor.
 */
export function createTrustedClock(ports: { wallNow(): number; monotonicNow(): number; toleranceMs?: number }) {
  const tolerance = ports.toleranceMs ?? 5000;
  let anchor: { server: number; mono: number; wall: number } | undefined;
  /** Highest time ever trusted; signed time may not fall materially behind it, even after anchor loss. */
  let floor = 0;
  return {
    /** Returns false when the signed time would move behind time already trusted. */
    anchor(serverTime: number): boolean {
      this.now();
      if (serverTime < floor - tolerance) return false;
      anchor = { server: serverTime, mono: ports.monotonicNow(), wall: ports.wallNow() };
      floor = Math.max(floor, serverTime);
      return true;
    },
    now(): number | null {
      if (!anchor) return null;
      const mono = ports.monotonicNow(), wall = ports.wallNow();
      const elapsed = mono - anchor.mono;
      if (elapsed < 0 || Math.abs(wall - anchor.wall - elapsed) > tolerance) { anchor = undefined; return null; }
      const trusted = anchor.server + elapsed;
      floor = Math.max(floor, trusted);
      // Re-base so only drift within each interval counts toward the tolerance.
      anchor = { server: trusted, mono, wall };
      return trusted;
    },
  };
}
