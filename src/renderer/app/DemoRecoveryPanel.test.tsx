import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { DemoRecoveryPanel } from "./DemoRecoveryPanel";
import type { LearnableApi } from "@shared/contracts/desktop-api";
import type { DemoState } from "@shared/contracts/demo-recovery";

afterEach(() => { cleanup(); delete window.learnable; window.localStorage.clear(); });
it("explains recovery before entry and leaves immediately through the visible control", async () => {
  let state: DemoState = { phase: "idle", sequence: 0, restrictionFree: true, sessionId: null, deadline: null, leaseMs: 300000, reason: null };
  const demo = {
    getState: async () => state,
    start: async () => (state = { ...state, phase: "active", sessionId: "owned", sequence: 2, deadline: 300000 }),
    emergencyExit: vi.fn(async () => (state = { ...state, phase: "released", reason: "emergency-exit", sequence: 3 })),
  };
  window.learnable = { lockdown: { getState: vi.fn(), requestEntry: vi.fn(), reconcileAttempt: vi.fn(), confirmSubmission: vi.fn(), emergencyExit: vi.fn(), resumeSignIn: vi.fn(), onState: () => () => {} }, preflight: { prepareSchedule: vi.fn(), requestEntry: vi.fn() }, examAudio: { get: vi.fn(), screenReaderActive: vi.fn() }, resources: { open: vi.fn(), close: vi.fn(), onBlocked: () => () => {} }, demo, readToken: async () => null, writeToken: async () => {}, renewToken: async () => ({ kind: "refused" as const }), clearToken: async () => {}, examStarted() {}, reportCameraState() {} } satisfies LearnableApi;
  render(<DemoRecoveryPanel />);
  fireEvent.click(screen.getByRole("button", { name: "Show demo recovery" }));
  expect(screen.getByText(/Forced recovery may lose unsaved in-memory edits/)).toHaveTextContent("Work already saved on this device remains available for recovery.");
  fireEvent.click(await screen.findByRole("button", { name: "Start safe demo" }));
  fireEvent.click(await screen.findByRole("button", { name: "Emergency exit demo" }));
  await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("released"));
  expect(demo.emergencyExit).toHaveBeenCalledWith("owned");
  expect(screen.getByText(/Exiting does not submit/)).toBeVisible();
});

it("floats collapsed by default and keeps the emergency exit on screen while a demo runs", async () => {
  let state: DemoState = { phase: "active", sequence: 2, restrictionFree: true, sessionId: "owned", deadline: 300000, leaseMs: 300000, reason: null };
  const demo = { getState: async () => state, start: vi.fn(), emergencyExit: vi.fn(async () => (state = { ...state, phase: "released", reason: "emergency-exit" })) };
  window.learnable = { demo } as unknown as LearnableApi;
  render(<DemoRecoveryPanel />);
  const panel = screen.getByRole("complementary", { name: "Demo recovery" });
  expect(panel.className).toContain("fixed");
  expect(screen.queryByText(/Forced recovery/)).not.toBeInTheDocument();
  await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Recovery: active."));
  fireEvent.click(screen.getByRole("button", { name: "Emergency exit demo" }));
  await waitFor(() => expect(demo.emergencyExit).toHaveBeenCalledWith("owned"));
});

it("remembers that the student expanded it", () => {
  window.learnable = { demo: { getState: () => new Promise(() => {}), start: vi.fn(), emergencyExit: vi.fn() } } as unknown as LearnableApi;
  const { unmount } = render(<DemoRecoveryPanel />);
  const toggle = screen.getByRole("button", { name: "Show demo recovery" });
  expect(toggle).toHaveAttribute("aria-expanded", "false");
  fireEvent.click(toggle);
  unmount();
  render(<DemoRecoveryPanel />);
  expect(screen.getByRole("button", { name: "Hide demo recovery" })).toHaveAttribute("aria-expanded", "true");
});

it("states a longer development lease instead of five minutes", async () => {
  const state: DemoState = { phase: "active", sequence: 2, restrictionFree: true, sessionId: "owned", deadline: 7_200_000, leaseMs: 7_200_000, reason: null };
  window.learnable = { demo: { getState: async () => state, start: vi.fn(), emergencyExit: vi.fn() } } as unknown as LearnableApi;
  render(<DemoRecoveryPanel />);
  fireEvent.click(screen.getByRole("button", { name: "Show demo recovery" }));
  expect(await screen.findByText(/Maximum 120 minutes \(development lease\)\./)).toBeVisible();
});
