import { afterEach, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import type { LockdownState } from "@shared/contracts/lockdown";
import { SuspensionPanel } from "./SuspensionPanel";

afterEach(cleanup);
const base: LockdownState = { phase: "Suspended", sequence: 6, lockdownId: "00000000-0000-4000-8000-000000000001", deviceChallenge: "a".repeat(64), policyChallenge: "b".repeat(64), examId: "exam", candidateId: "candidate", policyId: "policy", policyVersion: 1, demoDeadline: 300000, admission: null, canAnswer: false, reason: "process-inspection-unavailable", suspensions: ["process-inspection-unavailable", "deadline-expired"], detectedApplications: [], connectivity: "connected", graceEndsAt: null };

it("explains every concurrent reason, preserves the deadline message and offers no staff code entry", () => {
  render(<SuspensionPanel state={base} />);
  expect(screen.getByRole("heading", { name: "Answering is suspended" })).toBeVisible();
  expect(screen.getByRole("alert")).toHaveTextContent("original deadline");
  expect(screen.getByText(/Running apps could not be checked/)).toBeVisible();
  expect(screen.getByText("The exam time has ended.")).toBeVisible();
  expect(screen.queryByLabelText("Staff challenge code")).toBeNull();
  expect(screen.queryByLabelText("Staff authorization code")).toBeNull();
  expect(screen.getByText(/Staff cannot resume it for you/)).toBeVisible();
});

it("names the forbidden applications to close, says the app will not close them, and does not resume on closing alone", () => {
  const detected = { ...base, reason: "forbidden-process-detected", suspensions: ["forbidden-process-detected"], detectedApplications: ["game.exe", "chat.exe"] };
  render(<SuspensionPanel state={detected} />);
  expect(screen.getByText(/Close game\.exe, chat\.exe\./)).toBeVisible();
  expect(screen.getByText(/will not close/)).toBeVisible();
  expect(screen.queryByRole("button", { name: "Resume answering" })).toBeNull();
});

it("explains an unavailable application check as a recoverable security reason", () => {
  const unavailable = { ...base, reason: "process-inspection-unavailable", suspensions: ["process-inspection-unavailable"] };
  render(<SuspensionPanel state={unavailable} />);
  expect(screen.getByText(/could not be checked/)).toBeVisible();
  expect(screen.getByText(/use emergency recovery or restart the app/)).toBeVisible();
});

it("renders nothing while answering is active", () => {
  const { container } = render(<SuspensionPanel state={{ ...base, phase: "Active", suspensions: [], reason: null }} />);
  expect(container).toBeEmptyDOMElement();
});

it("states local security logging honestly, including degradation and removed events", () => {
  const { rerender } = render(<SuspensionPanel state={{ ...base, securityLogging: { status: "recording", unrecordedEvents: 0, droppedEvents: 0 } }} />);
  expect(screen.getByTestId("security-logging")).toHaveTextContent(/An administrator can change this log/);
  rerender(<SuspensionPanel state={{ ...base, securityLogging: { status: "recording", unrecordedEvents: 0, droppedEvents: 3 } }} />);
  expect(screen.getByTestId("security-logging")).toHaveTextContent(/3 older events were removed, so the log is not complete/);
  rerender(<SuspensionPanel state={{ ...base, securityLogging: { status: "degraded", unrecordedEvents: 2, droppedEvents: 0 } }} />);
  expect(screen.getByTestId("security-logging")).toHaveTextContent(/2 recent events could not be logged/);
});

it("says that events stay on this computer and that no one at the exam service has them", () => {
  const states = [
    { status: "recording" as const, unrecordedEvents: 0, droppedEvents: 0 },
    { status: "recording" as const, unrecordedEvents: 0, droppedEvents: 3 },
    { status: "degraded" as const, unrecordedEvents: 2, droppedEvents: 0 },
  ];
  for (const securityLogging of states) {
    const { unmount } = render(<SuspensionPanel state={{ ...base, securityLogging }} />);
    const text = screen.getByTestId("security-logging").textContent ?? "";
    expect(text).toMatch(/logged on this computer only/);
    expect(text).toMatch(/not sent to the exam service/);
    expect(text).not.toMatch(/invigilator|proctor|lecturer|staff can see|monitored by/i);
    unmount();
  }
});

it("offers no staff code entry when this build has no staff authorization and explains the recovery path", () => {
  render(<SuspensionPanel state={{ ...base }} />);
  expect(screen.queryByLabelText("Staff authorization code")).toBeNull();
  expect(screen.queryByRole("button", { name: "Resume answering" })).toBeNull();
  expect(screen.getByText(/Staff cannot resume it for you/)).toBeVisible();
  expect(screen.getByRole("alert")).toHaveTextContent(/answers are saved.*original deadline/);
});

it("does not tell the student to use emergency recovery for a reason that resumes by itself", () => {
  const lost = { ...base, reason: "service-disconnected", suspensions: ["service-disconnected"] };
  render(<SuspensionPanel state={lost} />);
  expect(screen.queryByText(/Staff cannot resume it/)).toBeNull();
  expect(screen.queryByLabelText("Staff authorization code")).toBeNull();
});

it("leaves a refused sign-in alone to the re-sign-in prompt, and lists it alongside other reasons", () => {
  const refused = { ...base, reason: "sign-in-refused", suspensions: ["sign-in-refused"] };
  const { rerender } = render(<SuspensionPanel state={refused} />);
  expect(screen.queryByRole("heading", { name: "Answering is suspended" })).not.toBeInTheDocument();
  rerender(<SuspensionPanel state={{ ...refused, reason: "process-inspection-unavailable", suspensions: ["process-inspection-unavailable", "sign-in-refused"] }} />);
  expect(screen.getByText(/sign in again/i)).toBeVisible();
});

it("says lost keyboard controls resume by themselves and asks no staff code for them", () => {
  const lost = { ...base, reason: "required-input-control-failed", suspensions: ["required-input-control-failed"] };
  render(<SuspensionPanel state={lost} />);
  expect(screen.getByText(/keys that block app switching stopped working/)).toHaveTextContent(/resumes when they work again/);
  expect(screen.queryByText(/Staff cannot resume it/)).toBeNull();
});

it("says in one alert what happened and that work is safe, again only when the reasons change", () => {
  const first = { ...base, suspensions: ["process-inspection-unavailable"] };
  const { rerender } = render(<SuspensionPanel state={first} />);
  const alert = screen.getByRole("alert");
  expect(alert).toHaveTextContent(/^Answering is suspended\s*Running apps could not be checked.*Your answers are saved\. The clock keeps running to the original deadline/);
  // A later update with the same reasons keeps the same alert, so nothing is spoken again.
  rerender(<SuspensionPanel state={{ ...first, sequence: 7, suspensions: ["process-inspection-unavailable"] }} />);
  expect(screen.getByRole("alert")).toBe(alert);
  rerender(<SuspensionPanel state={{ ...first, sequence: 8, suspensions: ["process-inspection-unavailable", "deadline-expired"] }} />);
  expect(screen.getByRole("alert")).not.toBe(alert);
  expect(screen.getByRole("alert")).toHaveTextContent(/The exam time has ended\./);
});
