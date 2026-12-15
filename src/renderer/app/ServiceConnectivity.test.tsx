import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import type { LockdownState } from "@shared/contracts/lockdown";
import { ServiceConnectivity } from "./ServiceConnectivity";
import { SuspensionPanel } from "./SuspensionPanel";

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); });

const admission = { schemaVersion: 2, purpose: "exam-admission", scheduleId: "e", enrollmentId: "n", sessionId: "s", candidateId: "c", examId: "e", attemptId: "a", lockdownId: "00000000-0000-4000-8000-000000000001", deviceChallenge: "a".repeat(64), policyChallenge: "b".repeat(64), policyId: "p", policyVersion: 1, issuedAt: 0, expiresAt: 60000, serverTime: 0, deadline: 1_800_000 } as const;
const active: LockdownState = { phase: "Active", sequence: 5, lockdownId: admission.lockdownId, deviceChallenge: admission.deviceChallenge, policyChallenge: admission.policyChallenge, examId: "e", candidateId: "c", policyId: "p", policyVersion: 1, demoDeadline: 300000, admission, canAnswer: true, reason: null, suspensions: [], detectedApplications: [], connectivity: "connected", graceEndsAt: null };

it("announces each connectivity change once, without a countdown", () => {
  const { rerender } = render(<ServiceConnectivity state={active} />);
  const region = screen.getByRole("status");
  expect(region).toBeEmptyDOMElement();
  rerender(<ServiceConnectivity state={{ ...active, sequence: 6, connectivity: "interrupted", graceEndsAt: 31_000 }} />);
  const interrupted = region.textContent;
  expect(interrupted).toMatch(/connection to the exam service lost/i);
  rerender(<ServiceConnectivity state={{ ...active, sequence: 7, connectivity: "interrupted", graceEndsAt: 31_000 }} />);
  expect(region.textContent).toBe(interrupted);
  rerender(<ServiceConnectivity state={{ ...active, sequence: 8, phase: "Suspended", canAnswer: false, connectivity: "disconnected", suspensions: ["service-disconnected"], reason: "service-disconnected" }} />);
  // The suspension panel speaks a 30-second outage; the banner stays on screen without speaking.
  expect(region).toBeEmptyDOMElement();
  expect(screen.getByText(/Answering is paused/)).toBeVisible();
  rerender(<ServiceConnectivity state={{ ...active, sequence: 9 }} />);
  expect(region.textContent).toMatch(/restored/i);
});

it("leaves outage text in exactly one live region when an interruption becomes a suspension", () => {
  const interrupted: LockdownState = { ...active, sequence: 6, connectivity: "interrupted", graceEndsAt: 31_000 };
  const suspended: LockdownState = { ...active, sequence: 7, phase: "Suspended", canAnswer: false, connectivity: "disconnected", suspensions: ["service-disconnected"], reason: "service-disconnected" };
  const both = (state: LockdownState) => <><ServiceConnectivity state={state} /><SuspensionPanel state={state} /></>;
  const { rerender } = render(both(interrupted));
  const spoken = () => [...globalThis.document.querySelectorAll('[role="status"], [role="alert"]')]
    .filter(node => /exam service|30 seconds/.test(node.textContent ?? ""));
  expect(spoken()).toHaveLength(1);
  rerender(both(suspended));
  expect(spoken()).toHaveLength(1);
  expect(spoken()[0]).toHaveAttribute("role", "alert");
  expect(spoken()[0]).toHaveTextContent(/Answering is suspended\s*The exam service could not be reached for 30 seconds/);
});
