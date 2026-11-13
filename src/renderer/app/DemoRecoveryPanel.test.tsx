import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { DemoRecoveryPanel } from "./DemoRecoveryPanel";
import type { LearnableApi } from "@shared/contracts/desktop-api";
import type { DemoState } from "@shared/contracts/demo-recovery";

afterEach(() => { cleanup(); delete window.learnable; });
it("explains recovery before entry and leaves immediately through the visible control", async () => {
  let state: DemoState = { phase: "idle", sequence: 0, restrictionFree: true, sessionId: null, deadline: null, reason: null };
  const demo = {
    getState: async () => state,
    start: async () => (state = { ...state, phase: "active", sessionId: "owned", sequence: 2, deadline: 300000 }),
    emergencyExit: vi.fn(async () => (state = { ...state, phase: "released", reason: "emergency-exit", sequence: 3 })),
  };
  window.learnable = { lockdown: { getState: vi.fn(), requestEntry: vi.fn(), presentAdmission: vi.fn(), presentSubmission: vi.fn(), presentSessionStatus: vi.fn(), reportObservation: vi.fn(), requestResume: vi.fn(), requestStaffExit: vi.fn(), admissionFailed: vi.fn(), reconcileAttempt: vi.fn(), confirmSubmission: vi.fn(), emergencyExit: vi.fn(), resumeSignIn: vi.fn(), onState: () => () => {} }, preflight: { prepare: vi.fn(), prepareSchedule: vi.fn(), requestEntry: vi.fn() }, resources: { open: vi.fn(), close: vi.fn(), onBlocked: () => () => {} }, demo, readToken: async () => null, writeToken: async () => {}, renewToken: async () => ({ kind: "refused" as const }), clearToken: async () => {}, examStarted() {}, reportCameraState() {} } satisfies LearnableApi;
  render(<DemoRecoveryPanel />);
  expect(screen.getByText(/Forced recovery may lose unsaved in-memory edits/)).toHaveTextContent("Work already saved on this device remains available for recovery.");
  fireEvent.click(await screen.findByRole("button", { name: "Start safe demo" }));
  fireEvent.click(await screen.findByRole("button", { name: "Emergency exit demo" }));
  await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("released"));
  expect(demo.emergencyExit).toHaveBeenCalledWith("owned");
  expect(screen.getByText(/Exiting does not submit/)).toBeVisible();
});
