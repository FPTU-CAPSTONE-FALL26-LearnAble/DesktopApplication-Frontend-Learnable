import { beforeEach, expect, it, vi } from "vitest";
import { act, render, renderHook, screen } from "@testing-library/react";
import type { PresenceWatchOptions } from "@/lib/vision/presenceWatch";
import { examPlayer } from "@/strings";
import { usePresenceMonitor } from "./usePresenceMonitor";
import { PresenceNotice } from "./PresenceNotice";

const announce = vi.hoisted(() => vi.fn());
const play = vi.hoisted(() => vi.fn());
vi.mock("@/shared/a11y/announcer", () => ({ announce }));
vi.mock("@/lib/audio/cues", () => ({ cues: { play } }));

const tracker = { awayAfterMs: 2_000, crowdedAfterMs: 2_000, clearAfterSamples: 2, remindEveryMs: 10_000 };

function fakeWatch() {
  const stop = vi.fn();
  let options: PresenceWatchOptions | null = null;
  const start = vi.fn(async (opened: PresenceWatchOptions) => {
    options = opened;
    return { stop };
  });
  /** Feeds one sample a second from `from`. */
  const feed = (counts: number[], from = 0) => act(() => {
    counts.forEach((count, i) => options?.onSample(count, from + i * 1_000));
  });
  return { start, stop, feed };
}

beforeEach(() => {
  announce.mockClear();
  play.mockClear();
});

it("does not watch without a camera that passed the device check, or while the attempt is not open", () => {
  const { start } = fakeWatch();
  const { rerender } = renderHook(props => usePresenceMonitor({ ...props, start, tracker }),
    { initialProps: { deviceId: null as string | null, enabled: true } });
  rerender({ deviceId: "cam", enabled: false });
  expect(start).not.toHaveBeenCalled();
});

it("says MSG16 with the warning tone once the frame stays empty, and again later", async () => {
  const watch = fakeWatch();
  const { result } = renderHook(() => usePresenceMonitor({ deviceId: "cam", enabled: true, start: watch.start, tracker }));
  await act(async () => {});
  expect(watch.start).toHaveBeenCalledWith(expect.objectContaining({ deviceId: "cam" }));

  watch.feed([1, 0, 0]);
  expect(result.current.away).toBe(false);
  expect(announce).not.toHaveBeenCalled();

  watch.feed([0], 3_000);
  expect(result.current.away).toBe(true);
  expect(announce).toHaveBeenCalledWith(examPlayer.outOfFrame, { assertive: true });
  expect(play).toHaveBeenCalledWith("warning");

  watch.feed([0], 13_000);
  expect(announce).toHaveBeenCalledTimes(2);
});

it("clears the notice and says so when the student is back", async () => {
  const watch = fakeWatch();
  const { result } = renderHook(() => usePresenceMonitor({ deviceId: "cam", enabled: true, start: watch.start, tracker }));
  await act(async () => {});
  watch.feed([0, 0, 0, 1, 1]);
  expect(result.current.away).toBe(false);
  expect(announce).toHaveBeenLastCalledWith(examPlayer.backInFrame);
});

it("stops the camera when the attempt ends", async () => {
  const watch = fakeWatch();
  const { rerender } = renderHook(({ enabled }) => usePresenceMonitor({ deviceId: "cam", enabled, start: watch.start, tracker }),
    { initialProps: { enabled: true } });
  await act(async () => {});
  rerender({ enabled: false });
  expect(watch.stop).toHaveBeenCalledTimes(1);
});

it("stays silent when the camera or the face model cannot be opened", async () => {
  const start = vi.fn(async () => { throw new Error("no model"); });
  const { result } = renderHook(() => usePresenceMonitor({ deviceId: "cam", enabled: true, start, tracker }));
  await act(async () => {});
  expect(result.current.away).toBe(false);
  expect(announce).not.toHaveBeenCalled();
});

it("warns about another person in frame, and says when the student is alone again", async () => {
  const watch = fakeWatch();
  const { result } = renderHook(() => usePresenceMonitor({ deviceId: "cam", enabled: true, start: watch.start, tracker }));
  await act(async () => {});
  watch.feed([1, 2, 2]);
  expect(result.current.crowded).toBe(false);
  watch.feed([2], 3_000);
  expect(result.current).toEqual({ away: false, crowded: true });
  expect(announce).toHaveBeenCalledWith(examPlayer.anotherPerson, { assertive: true });
  expect(play).toHaveBeenCalledWith("warning");
  watch.feed([1, 1], 4_000);
  expect(result.current.crowded).toBe(false);
  expect(announce).toHaveBeenLastCalledWith(examPlayer.aloneInFrame);
});

it("tells the caller each change in the order it is said", async () => {
  const watch = fakeWatch();
  const onChange = vi.fn();
  renderHook(() => usePresenceMonitor({ deviceId: "cam", enabled: true, start: watch.start, tracker, onChange }));
  await act(async () => {});
  watch.feed([0, 0, 0, 2, 2, 2]);
  expect(onChange.mock.calls.map(([change]) => change)).toEqual([
    { condition: "away", change: "start" },
    { condition: "away", change: "clear" },
    { condition: "crowded", change: "start" },
  ]);
});

it("shows the notice for each condition, without a live region, since the message is already spoken", () => {
  const { rerender } = render(<PresenceNotice state={{ away: false, crowded: false }} />);
  expect(screen.queryByTestId("presence-notice")).toBeNull();
  rerender(<PresenceNotice state={{ away: true, crowded: false }} />);
  const notice = screen.getByTestId("presence-notice");
  expect(notice).toHaveTextContent(examPlayer.outOfFrame);
  expect(notice).toHaveAttribute("role", "note");
  rerender(<PresenceNotice state={{ away: false, crowded: true }} />);
  expect(screen.getByTestId("presence-notice")).toHaveTextContent(examPlayer.anotherPerson);
});
