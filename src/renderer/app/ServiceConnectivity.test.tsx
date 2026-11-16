import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import type { LockdownApi, LockdownResult, LockdownState } from "@shared/contracts/lockdown";
import { ServiceUnreachableError } from "@/api/admission";
import { ServiceConnectivity } from "./ServiceConnectivity";
import { SuspensionPanel } from "./SuspensionPanel";

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); });

const admission = { schemaVersion: 1, purpose: "exam-admission", sessionId: "s", candidateId: "c", examId: "e", attemptId: "a", lockdownId: "00000000-0000-4000-8000-000000000001", deviceChallenge: "a".repeat(64), policyChallenge: "b".repeat(64), policyId: "p", policyVersion: 1, issuedAt: 0, expiresAt: 60000, serverTime: 0, deadline: 1_800_000 } as const;
const active: LockdownState = { phase: "Active", sequence: 5, lockdownId: admission.lockdownId, deviceChallenge: admission.deviceChallenge, policyChallenge: admission.policyChallenge, examId: "e", candidateId: "c", policyId: "p", policyVersion: 1, demoDeadline: 300000, admission, canAnswer: true, reason: null, suspensions: [], detectedApplications: [], staffChallenge: null, connectivity: "connected", statusChallenge: "c".repeat(64), graceEndsAt: null };
const ok: LockdownResult = { ok: true, state: active };
const document = { keyId: "k", payload: "{}", signature: `${"A".repeat(86)}==` };
function bridge(present: LockdownResult = ok) {
  return { reportObservation: vi.fn(async () => ok), presentSessionStatus: vi.fn(async () => present) } as unknown as LockdownApi & { reportObservation: ReturnType<typeof vi.fn>; presentSessionStatus: ReturnType<typeof vi.fn> };
}
const tick = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

it("measures the service with a signed-status request bound to main's challenge, whatever the browser online flag says", async () => {
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
  const api = bridge(); const transport = vi.fn(async () => document);
  render(<ServiceConnectivity state={active} api={api} transport={transport} />);
  await tick(10_000);
  expect(transport.mock.calls[0].slice(0, 2)).toEqual(["exam-session-status", expect.objectContaining({ attemptId: "a", statusChallenge: "c".repeat(64), lockdownId: admission.lockdownId })]);
  expect(api.presentSessionStatus).toHaveBeenCalledWith({ requestId: expect.any(String), lockdownId: admission.lockdownId, document });
  expect(api.reportObservation).not.toHaveBeenCalled();
});

it("reports an unreachable service even when the browser claims to be online", async () => {
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(true);
  const api = bridge(); const transport = vi.fn(async () => { throw new ServiceUnreachableError("down"); });
  render(<ServiceConnectivity state={active} api={api} transport={transport} />);
  await tick(10_000);
  expect(api.reportObservation).toHaveBeenCalledWith({ requestId: expect.any(String), lockdownId: admission.lockdownId, observation: "service-unreachable" });
  expect(api.presentSessionStatus).not.toHaveBeenCalled();
});

it("does not report unreachable when the service answers but refuses evidence", async () => {
  const api = bridge(); const transport = vi.fn(async () => { throw new Error("404"); });
  render(<ServiceConnectivity state={active} api={api} transport={transport} />);
  await tick(10_000);
  expect(api.reportObservation).not.toHaveBeenCalled();
});

it("keeps trying while suspended for connectivity and announces each state change once, without a countdown", async () => {
  const api = bridge(); const transport = vi.fn(async () => { throw new ServiceUnreachableError("down"); });
  const { rerender } = render(<ServiceConnectivity state={active} api={api} transport={transport} />);
  const region = screen.getByRole("status");
  expect(region).toBeEmptyDOMElement();
  rerender(<ServiceConnectivity state={{ ...active, sequence: 6, connectivity: "interrupted", graceEndsAt: 31_000 }} api={api} transport={transport} />);
  const interrupted = region.textContent;
  expect(interrupted).toMatch(/interrupted/i);
  await tick(5_000);
  rerender(<ServiceConnectivity state={{ ...active, sequence: 7, connectivity: "interrupted", graceEndsAt: 31_000 }} api={api} transport={transport} />);
  expect(region.textContent).toBe(interrupted);
  rerender(<ServiceConnectivity state={{ ...active, sequence: 8, phase: "Suspended", canAnswer: false, connectivity: "disconnected", suspensions: ["service-disconnected"], reason: "service-disconnected" }} api={api} transport={transport} />);
  // The suspension panel speaks a 30-second outage; the banner stays on screen without speaking.
  expect(region).toBeEmptyDOMElement();
  expect(screen.getByText(/Answering is paused/)).toBeVisible();
  const calls = transport.mock.calls.length;
  await tick(6_000);
  expect(transport.mock.calls.length).toBeGreaterThan(calls);
  rerender(<ServiceConnectivity state={{ ...active, sequence: 9 }} api={api} transport={transport} />);
  expect(region.textContent).toMatch(/restored/i);
});

it("stops polling once the attempt is backend-submitted or restrictions are released", async () => {
  const api = bridge(); const transport = vi.fn(async () => document);
  const { rerender } = render(<ServiceConnectivity state={{ ...active, phase: "Suspended", canAnswer: false, suspensions: ["submission-reconciliation"] }} api={api} transport={transport} />);
  await tick(30_000);
  expect(transport).not.toHaveBeenCalled();
  rerender(<ServiceConnectivity state={{ ...active, phase: "Released", statusChallenge: null }} api={api} transport={transport} />);
  await tick(30_000);
  expect(transport).not.toHaveBeenCalled();
});

it("does not overlap requests and stops on unmount", async () => {
  const api = bridge(); let release!: () => void;
  const transport = vi.fn(() => new Promise<typeof document>(resolve => { release = () => resolve(document); }));
  const { unmount } = render(<ServiceConnectivity state={active} api={api} transport={transport} />);
  await tick(40_000);
  expect(transport).toHaveBeenCalledTimes(1);
  unmount(); release();
  await tick(60_000);
  expect(transport).toHaveBeenCalledTimes(1);
});

it("leaves outage text in exactly one live region when an interruption becomes a suspension", () => {
  const interrupted: LockdownState = { ...active, sequence: 6, connectivity: "interrupted", graceEndsAt: 31_000 };
  const suspended: LockdownState = { ...active, sequence: 7, phase: "Suspended", canAnswer: false, connectivity: "disconnected", suspensions: ["service-disconnected"], reason: "service-disconnected" };
  const both = (state: LockdownState) => <><ServiceConnectivity state={state} api={undefined} /><SuspensionPanel state={state} api={undefined} /></>;
  const { rerender } = render(both(interrupted));
  const spoken = () => [...globalThis.document.querySelectorAll('[role="status"], [role="alert"]')]
    .filter(node => /exam service|30 seconds/.test(node.textContent ?? ""));
  expect(spoken()).toHaveLength(1);
  rerender(both(suspended));
  expect(spoken()).toHaveLength(1);
  expect(spoken()[0]).toHaveAttribute("role", "alert");
  expect(spoken()[0]).toHaveTextContent(/Answering is suspended\s*The exam service could not be reached for 30 seconds/);
});
