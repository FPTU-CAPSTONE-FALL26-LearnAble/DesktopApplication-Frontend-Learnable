import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { serverClock } from "@/lib/time/serverClock";
import { announce } from "@/shared/a11y/announcer";
import { vi as copy } from "@/shared/strings/vi";
import { useExamTimer } from "./useExamTimer";

vi.mock("@/shared/a11y/announcer", () => ({ announce: vi.fn() }));
let now: number;
beforeEach(() => {
  vi.useFakeTimers(); vi.clearAllMocks();
  now = Date.parse("2026-10-31T03:00:00.000Z");
  vi.spyOn(serverClock, "now").mockImplementation(() => now);
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.useRealTimers(); });

function advance(ms: number) {
  act(() => { now += ms; vi.advanceTimersByTime(ms); });
}

describe("exam timer announcements", () => {
  it("does not announce ordinary countdown ticks", () => {
    const expire = vi.fn();
    const deadline = new Date(now + 40 * 60_000).toISOString();
    const { result } = renderHook(() => useExamTimer(deadline, expire));
    advance(10_000);
    expect(result.current.remainingMs).toBe(40 * 60_000 - 10_000);
    expect(announce).not.toHaveBeenCalled(); expect(expire).not.toHaveBeenCalled();
  });
  it("announces a warning once, even across subsequent ticks and renders", () => {
    const deadline = new Date(now + 60_000).toISOString();
    const { rerender } = renderHook(() => useExamTimer(deadline, () => {}));
    expect(announce).toHaveBeenCalledWith(copy.announce.timeRemaining(1), { assertive: true });
    advance(20_000); rerender();
    expect(announce).toHaveBeenCalledOnce();
  });
  it("uses the latest expiry callback once and clamps the visible time to zero", () => {
    const deadline = new Date(now + 2000).toISOString();
    const first = vi.fn(), latest = vi.fn();
    const { result, rerender } = renderHook(({ expire }) => useExamTimer(deadline, expire), { initialProps: { expire: first } });
    rerender({ expire: latest }); advance(2000); advance(5000);
    expect(first).not.toHaveBeenCalled(); expect(latest).toHaveBeenCalledOnce();
    expect(result.current.remainingMs).toBe(0);
  });
  it("resets remaining time and re-arms expiry when the deadline is extended", () => {
    const expire = vi.fn();
    const { result, rerender } = renderHook(({ endsAt }) => useExamTimer(endsAt, expire), {
      initialProps: { endsAt: new Date(now + 2000).toISOString() },
    });
    advance(2000);
    expect(expire).toHaveBeenCalledTimes(1);
    expect(result.current.remainingMs).toBe(0);
    rerender({ endsAt: new Date(now + 5000).toISOString() });
    expect(result.current.remainingMs).toBe(5000);
    advance(5000);
    expect(expire).toHaveBeenCalledTimes(2);
  });
});
