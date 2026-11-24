import { afterEach, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import type { LockdownState } from "@shared/contracts/lockdown";
import { SuspensionPanel } from "./SuspensionPanel";

afterEach(cleanup);
const base: LockdownState = { phase: "Suspended", sequence: 6, lockdownId: "00000000-0000-4000-8000-000000000001", deviceChallenge: "a".repeat(64), policyChallenge: "b".repeat(64), examId: "exam", candidateId: "candidate", policyId: "policy", policyVersion: 1, demoDeadline: 300000, admission: null, canAnswer: false, reason: "process-inspection-unavailable", suspensions: ["process-inspection-unavailable", "deadline-expired"], detectedApplications: [], staffChallenge: "LA-CHAL1.example", connectivity: "connected", statusChallenge: null, graceEndsAt: null };

it("explains every concurrent reason, preserves the deadline message and offers no staff code entry", () => {
  render(<SuspensionPanel state={base} />);
  expect(screen.getByRole("heading", { name: "Answering is suspended" })).toBeVisible();
  expect(screen.getByRole("alert")).toHaveTextContent("original deadline");
  expect(screen.getByText(/Forbidden applications could not be checked/)).toBeVisible();
  expect(screen.getByText("The exam time has ended.")).toBeVisible();
  expect(screen.queryByLabelText("Staff challenge code")).toBeNull();
  expect(screen.queryByLabelText("Staff authorization code")).toBeNull();
  expect(screen.getByText(/Staff cannot resume this session from here/)).toBeVisible();
});

it("names the forbidden applications to close, says the app will not close them, and does not resume on closing alone", () => {
  const detected = { ...base, reason: "forbidden-process-detected", suspensions: ["forbidden-process-detected"], detectedApplications: ["game.exe", "chat.exe"] };
  render(<SuspensionPanel state={detected} />);
  expect(screen.getByText(/Close game\.exe, chat\.exe yourself/)).toBeVisible();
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
  expect(screen.getByTestId("security-logging")).toHaveTextContent(/can be changed by an administrator/);
  rerender(<SuspensionPanel state={{ ...base, securityLogging: { status: "recording", unrecordedEvents: 0, droppedEvents: 3 } }} />);
  expect(screen.getByTestId("security-logging")).toHaveTextContent(/not a complete history/);
  rerender(<SuspensionPanel state={{ ...base, securityLogging: { status: "degraded", unrecordedEvents: 2, droppedEvents: 0 } }} />);
  expect(screen.getByTestId("security-logging")).toHaveTextContent(/degraded: 2 recent security events were not saved/);
});

it("says without an uploader that events stay on this computer and that no one at the exam service has them", () => {
  const states = [
    { status: "recording" as const, unrecordedEvents: 0, droppedEvents: 0 },
    { status: "recording" as const, unrecordedEvents: 0, droppedEvents: 3 },
    { status: "degraded" as const, unrecordedEvents: 2, droppedEvents: 0 },
  ];
  for (const securityLogging of states) {
    const { unmount } = render(<SuspensionPanel state={{ ...base, securityLogging }} />);
    const text = screen.getByTestId("security-logging").textContent ?? "";
    expect(text).toMatch(/recorded on this computer/);
    expect(text).toMatch(/have not been received by the exam service/);
    expect(text).not.toMatch(/invigilator|proctor|lecturer|staff can see|monitored by/i);
    unmount();
  }
});

it("describes upload recovery without implying a complete record and without audit contents", () => {
  const logging = (upload: NonNullable<LockdownState["securityLogging"]>["upload"]): LockdownState => ({ ...base, securityLogging: { status: "recording", unrecordedEvents: 0, droppedEvents: 0, upload } });
  const none = { acknowledgedEvents: 0, unacknowledgedEvents: 0, lostBeforeUpload: 0, undeliverableEvents: 0 };
  const { rerender } = render(<SuspensionPanel state={logging({ ...none, state: "up-to-date", acknowledgedEvents: 12 })} />);
  expect(screen.getByTestId("security-upload")).toHaveTextContent(/12 security events have been received by the exam service/);
  rerender(<SuspensionPanel state={logging({ ...none, state: "retrying", unacknowledgedEvents: 4 })} />);
  expect(screen.getByTestId("security-upload")).toHaveTextContent(/4 events are waiting to be sent and will be retried.*answers, saving, and leaving the exam are not affected/);
  rerender(<SuspensionPanel state={logging({ ...none, state: "pending", acknowledgedEvents: 2, lostBeforeUpload: 5, undeliverableEvents: 1 })} />);
  expect(screen.getByTestId("security-upload")).toHaveTextContent(/5 events were removed from this device before they were sent.*1 event could not be delivered.*not a complete record/);
});

it("offers no staff code entry when this build has no staff authorization and explains the recovery path", () => {
  render(<SuspensionPanel state={{ ...base, staffChallenge: null }} />);
  expect(screen.queryByLabelText("Staff authorization code")).toBeNull();
  expect(screen.queryByRole("button", { name: "Resume answering" })).toBeNull();
  expect(screen.getByText(/Staff cannot resume this session from here/)).toBeVisible();
  expect(screen.getByText(/saved answers and the original deadline are kept/)).toBeVisible();
});

it("does not tell the student to use emergency recovery for a reason that resumes by itself", () => {
  const lost = { ...base, staffChallenge: null, reason: "service-disconnected", suspensions: ["service-disconnected"] };
  render(<SuspensionPanel state={lost} />);
  expect(screen.queryByText(/Staff cannot resume this session/)).toBeNull();
  expect(screen.queryByLabelText("Staff authorization code")).toBeNull();
});

it("leaves a refused sign-in alone to the re-sign-in prompt, and lists it alongside other reasons", () => {
  const refused = { ...base, reason: "sign-in-refused", suspensions: ["sign-in-refused"], staffChallenge: null };
  const { rerender } = render(<SuspensionPanel state={refused} />);
  expect(screen.queryByRole("heading", { name: "Answering is suspended" })).not.toBeInTheDocument();
  rerender(<SuspensionPanel state={{ ...refused, reason: "process-inspection-unavailable", suspensions: ["process-inspection-unavailable", "sign-in-refused"] }} />);
  expect(screen.getByText(/sign in again/i)).toBeVisible();
});

it("says lost keyboard controls resume by themselves and asks no staff code for them", () => {
  const lost = { ...base, reason: "required-input-control-failed", suspensions: ["required-input-control-failed"] };
  render(<SuspensionPanel state={lost} />);
  expect(screen.getByText(/keyboard controls that restrict switching applications stopped working/)).toHaveTextContent(/resumes automatically/);
  expect(screen.queryByText(/Staff cannot resume this session/)).toBeNull();
});

it("says in one alert what happened and that work is safe, again only when the reasons change", () => {
  const first = { ...base, suspensions: ["process-inspection-unavailable"] };
  const { rerender } = render(<SuspensionPanel state={first} />);
  const alert = screen.getByRole("alert");
  expect(alert).toHaveTextContent(/^Answering is suspended\s*Forbidden applications could not be checked.*Your answers are saved and the exam clock keeps running/);
  // A later update with the same reasons keeps the same alert, so nothing is spoken again.
  rerender(<SuspensionPanel state={{ ...first, sequence: 7, suspensions: ["process-inspection-unavailable"] }} />);
  expect(screen.getByRole("alert")).toBe(alert);
  rerender(<SuspensionPanel state={{ ...first, sequence: 8, suspensions: ["process-inspection-unavailable", "deadline-expired"] }} />);
  expect(screen.getByRole("alert")).not.toBe(alert);
  expect(screen.getByRole("alert")).toHaveTextContent(/The exam time has ended\./);
});
