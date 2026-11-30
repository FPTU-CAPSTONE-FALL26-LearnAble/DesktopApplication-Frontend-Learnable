import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { DemoRecoveryPanel } from "./DemoRecoveryPanel";
import type { LearnableApi } from "@shared/contracts/desktop-api";
import type { DemoState } from "@shared/contracts/demo-recovery";

const base: DemoState = { phase: "idle", sequence: 0, restrictionFree: true, sessionId: null, deadline: null, leaseMs: 300000, reason: null };
function mount(getState: () => Promise<DemoState>) {
  window.learnable = { demo: { getState, start: vi.fn(), emergencyExit: vi.fn() } } as unknown as LearnableApi;
  return render(<DemoRecoveryPanel />);
}

afterEach(() => { cleanup(); vi.useRealTimers(); delete window.learnable; window.localStorage.clear(); });

it.each(["idle", "arming", "active"] as const)("stays hidden while recovery is %s", async phase => {
  const getState = vi.fn(async () => ({ ...base, phase }));
  mount(getState);
  await waitFor(() => expect(getState).toHaveBeenCalled());
  expect(screen.queryByRole("complementary", { name: "Demo recovery" })).not.toBeInTheDocument();
});

it("appears once the shortcut has released the session and explains what exiting kept", async () => {
  vi.useFakeTimers();
  let state: DemoState = { ...base, phase: "active", sessionId: "owned", sequence: 2, deadline: 300000 };
  mount(async () => state);
  await act(async () => { await vi.advanceTimersByTimeAsync(0); });
  expect(screen.queryByRole("complementary")).not.toBeInTheDocument();
  state = { ...state, phase: "released", reason: "emergency-exit", sequence: 3 };
  await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
  const panel = screen.getByRole("complementary", { name: "Demo recovery" });
  expect(panel.className).toContain("fixed");
  expect(screen.getByRole("status")).toHaveTextContent("released");
  fireEvent.click(screen.getByRole("button", { name: "Show demo recovery" }));
  expect(screen.getByText(/Exiting does not submit/)).toBeVisible();
});

it("remembers that the student expanded it", async () => {
  const released = async () => ({ ...base, phase: "released" as const, reason: "emergency-exit" as const });
  const { unmount } = mount(released);
  const toggle = await screen.findByRole("button", { name: "Show demo recovery" });
  expect(toggle).toHaveAttribute("aria-expanded", "false");
  fireEvent.click(toggle);
  unmount();
  mount(released);
  expect(await screen.findByRole("button", { name: "Hide demo recovery" })).toHaveAttribute("aria-expanded", "true");
});

it("states a longer development lease instead of five minutes", async () => {
  mount(async () => ({ ...base, phase: "released", reason: "lease-limit", sessionId: "owned", leaseMs: 7_200_000 }));
  fireEvent.click(await screen.findByRole("button", { name: "Show demo recovery" }));
  expect(await screen.findByText(/Maximum 120 minutes \(development lease\)\./)).toBeVisible();
});
