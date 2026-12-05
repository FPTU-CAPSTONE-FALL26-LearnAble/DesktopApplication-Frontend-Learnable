import { expect, it, vi } from "vitest";
import { renderHook } from "@testing-library/react";
import type { MonitoringHeartbeatSender } from "../monitoring/heartbeat";
import { useMonitoringHeartbeat } from "./useMonitoringHeartbeat";

function fakeOpen() {
  const sender = { beat: vi.fn(async () => {}), stop: vi.fn(), status: () => "running" as const } satisfies MonitoringHeartbeatSender;
  return { sender, open: vi.fn(() => sender) };
}

it("beats only while the attempt is active, and stops when it ends", () => {
  const { sender, open } = fakeOpen();
  const { rerender } = renderHook(({ active }) => useMonitoringHeartbeat("attempt", "candidate", active, open), { initialProps: { active: false } });
  expect(open).not.toHaveBeenCalled();
  rerender({ active: true });
  expect(open).toHaveBeenCalledWith("attempt", "candidate", expect.objectContaining({ camera: expect.any(Function) }));
  rerender({ active: false });
  expect(sender.stop).toHaveBeenCalledTimes(1);
});

it("beats at once when the network comes back, and stops with the screen", () => {
  const { sender, open } = fakeOpen();
  const { unmount } = renderHook(() => useMonitoringHeartbeat("attempt", "candidate", true, open));
  window.dispatchEvent(new Event("online"));
  expect(sender.beat).toHaveBeenCalledTimes(1);
  unmount();
  expect(sender.stop).toHaveBeenCalledTimes(1);
  window.dispatchEvent(new Event("online"));
  expect(sender.beat).toHaveBeenCalledTimes(1);
});
