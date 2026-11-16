import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { LockdownApi, LockdownResult, LockdownState } from "@shared/contracts/lockdown";
import { encodeStaffToken } from "@shared/contracts/staff-authorization";
import { SuspensionPanel } from "./SuspensionPanel";

afterEach(cleanup);
const envelope = { keyId: "staff-test", payload: "{}", signature: `${"A".repeat(86)}==` };
const token = encodeStaffToken(envelope);
const base: LockdownState = { phase: "Suspended", sequence: 6, lockdownId: "00000000-0000-4000-8000-000000000001", deviceChallenge: "a".repeat(64), policyChallenge: "b".repeat(64), examId: "exam", candidateId: "candidate", policyId: "policy", policyVersion: 1, demoDeadline: 300000, admission: null, canAnswer: false, reason: "process-inspection-unavailable", suspensions: ["process-inspection-unavailable", "deadline-expired"], detectedApplications: [], staffChallenge: "LA-CHAL1.example", connectivity: "connected", statusChallenge: null, graceEndsAt: null };
function api(result: LockdownResult) {
  return { requestResume: vi.fn(async () => result), requestStaffExit: vi.fn(async () => result) } as unknown as LockdownApi & { requestResume: ReturnType<typeof vi.fn>; requestStaffExit: ReturnType<typeof vi.fn> };
}

it("explains every concurrent reason, preserves the deadline message and offers the staff challenge", () => {
  render(<SuspensionPanel state={base} api={api({ ok: true, state: base })} />);
  expect(screen.getByRole("heading", { name: "Answering is suspended" })).toBeVisible();
  expect(screen.getByRole("alert")).toHaveTextContent("original deadline");
  expect(screen.getByText(/Forbidden applications could not be checked/)).toBeVisible();
  expect(screen.getByText("The exam time has ended.")).toBeVisible();
  expect(screen.getByLabelText("Staff challenge code")).toHaveValue("LA-CHAL1.example");
  expect(screen.getByLabelText("Staff authorization code")).toBeVisible();
});

it("names the forbidden applications to close, says the app will not close them, and does not resume on closing alone", () => {
  const detected = { ...base, reason: "forbidden-process-detected", suspensions: ["forbidden-process-detected"], detectedApplications: ["game.exe", "chat.exe"] };
  render(<SuspensionPanel state={detected} api={api({ ok: true, state: base })} />);
  expect(screen.getByText(/Close game\.exe, chat\.exe yourself/)).toBeVisible();
  expect(screen.getByText(/will not close/)).toBeVisible();
  expect(screen.getByRole("button", { name: "Resume answering" })).toBeDisabled();
});

it("explains an unavailable application check as a recoverable security reason", async () => {
  const unavailable = { ...base, reason: "process-inspection-unavailable", suspensions: ["process-inspection-unavailable"] };
  render(<SuspensionPanel state={unavailable} api={api({ ok: true, state: base })} />);
  expect(screen.getByText(/could not be checked/)).toBeVisible();
  await userEvent.type(screen.getByLabelText("Staff authorization code"), token);
  expect(screen.getByRole("button", { name: "Resume answering" })).toBeEnabled();
});

it("renders nothing while answering is active", () => {
  const { container } = render(<SuspensionPanel state={{ ...base, phase: "Active", suspensions: [], reason: null }} api={api({ ok: true, state: base })} />);
  expect(container).toBeEmptyDOMElement();
});

it("submits a pasted code to resume and announces a partial result without claiming full resumption", async () => {
  const bridge = api({ ok: true, state: base });
  render(<SuspensionPanel state={base} api={bridge} />);
  await userEvent.type(screen.getByLabelText("Staff authorization code"), token);
  await userEvent.click(screen.getByRole("button", { name: "Resume answering" }));
  expect(bridge.requestResume).toHaveBeenCalledWith({ requestId: expect.any(String), lockdownId: base.lockdownId, document: envelope });
  expect(await screen.findByRole("status")).toHaveTextContent("Answering stays suspended");
  expect(screen.getByLabelText("Staff authorization code")).toHaveValue("");
});

it("announces a staff exit without claiming submission", async () => {
  const bridge = api({ ok: true, state: { ...base, phase: "Released", reason: "staff-exit" } });
  render(<SuspensionPanel state={base} api={bridge} />);
  await userEvent.type(screen.getByLabelText("Staff authorization code"), token);
  await userEvent.click(screen.getByRole("button", { name: "End restrictions (staff exit)" }));
  expect(bridge.requestStaffExit).toHaveBeenCalledOnce();
  expect(await screen.findByRole("status")).toHaveTextContent("not submitted");
});

it("rejects malformed input locally and reports bridge denials without echoing the code", async () => {
  const bridge = api({ ok: false, error: "DENIED", retryable: false, detail: "replayed" });
  render(<SuspensionPanel state={base} api={bridge} />);
  const input = screen.getByLabelText("Staff authorization code");
  await userEvent.type(input, "not a token");
  await userEvent.click(screen.getByRole("button", { name: "Resume answering" }));
  expect(await screen.findByText("That code is not a valid staff authorization for this device.")).toBeVisible();
  expect(bridge.requestResume).not.toHaveBeenCalled();
  await userEvent.clear(input);
  await userEvent.type(input, token);
  await userEvent.click(screen.getByRole("button", { name: "Resume answering" }));
  await waitFor(() => expect(screen.getByText("That authorization was already used. Ask staff for a new one.")).toBeVisible());
  expect(document.body.textContent).not.toContain(envelope.signature);
});

it("offers a service-time refresh when trusted time is uncertain", async () => {
  render(<SuspensionPanel state={base} api={api({ ok: false, error: "DENIED", retryable: true, detail: "time-uncertain" })} />);
  await userEvent.type(screen.getByLabelText("Staff authorization code"), token);
  await userEvent.click(screen.getByRole("button", { name: "Resume answering" }));
  expect(await screen.findByRole("button", { name: "Refresh service time" })).toBeVisible();
});

it("disables resume when only non-security reasons remain but still allows staff exit", async () => {
  render(<SuspensionPanel state={{ ...base, reason: "deadline-expired", suspensions: ["deadline-expired"] }} api={api({ ok: true, state: base })} />);
  await userEvent.type(screen.getByLabelText("Staff authorization code"), token);
  expect(screen.getByRole("button", { name: "Resume answering" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "End restrictions (staff exit)" })).toBeEnabled();
});

it("shows a non-submission notice after staff exit", () => {
  render(<SuspensionPanel state={{ ...base, phase: "Released", reason: "staff-exit", suspensions: [] }} api={api({ ok: true, state: base })} />);
  expect(screen.getByRole("status")).toHaveTextContent("not submitted");
});

it("states local security logging honestly, including degradation and removed events", () => {
  const { rerender } = render(<SuspensionPanel state={{ ...base, securityLogging: { status: "recording", unrecordedEvents: 0, droppedEvents: 0 } }} api={api({ ok: true, state: base })} />);
  expect(screen.getByTestId("security-logging")).toHaveTextContent(/can be changed by an administrator/);
  rerender(<SuspensionPanel state={{ ...base, securityLogging: { status: "recording", unrecordedEvents: 0, droppedEvents: 3 } }} api={api({ ok: true, state: base })} />);
  expect(screen.getByTestId("security-logging")).toHaveTextContent(/not a complete history/);
  rerender(<SuspensionPanel state={{ ...base, securityLogging: { status: "degraded", unrecordedEvents: 2, droppedEvents: 0 } }} api={api({ ok: true, state: base })} />);
  expect(screen.getByTestId("security-logging")).toHaveTextContent(/degraded: 2 recent security events were not saved/);
});

it("says without an uploader that events stay on this computer and that no one at the exam service has them", () => {
  const states = [
    { status: "recording" as const, unrecordedEvents: 0, droppedEvents: 0 },
    { status: "recording" as const, unrecordedEvents: 0, droppedEvents: 3 },
    { status: "degraded" as const, unrecordedEvents: 2, droppedEvents: 0 },
  ];
  for (const securityLogging of states) {
    const { unmount } = render(<SuspensionPanel state={{ ...base, securityLogging }} api={api({ ok: true, state: base })} />);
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
  const { rerender } = render(<SuspensionPanel state={logging({ ...none, state: "up-to-date", acknowledgedEvents: 12 })} api={api({ ok: true, state: base })} />);
  expect(screen.getByTestId("security-upload")).toHaveTextContent(/12 security events have been received by the exam service/);
  rerender(<SuspensionPanel state={logging({ ...none, state: "retrying", unacknowledgedEvents: 4 })} api={api({ ok: true, state: base })} />);
  expect(screen.getByTestId("security-upload")).toHaveTextContent(/4 events are waiting to be sent and will be retried.*answers, saving, and leaving the exam are not affected/);
  rerender(<SuspensionPanel state={logging({ ...none, state: "pending", acknowledgedEvents: 2, lostBeforeUpload: 5, undeliverableEvents: 1 })} api={api({ ok: true, state: base })} />);
  expect(screen.getByTestId("security-upload")).toHaveTextContent(/5 events were removed from this device before they were sent.*1 event could not be delivered.*not a complete record/);
});

it("offers no staff code entry when this build has no staff authorization and explains the recovery path", () => {
  render(<SuspensionPanel state={{ ...base, staffChallenge: null }} api={api({ ok: true, state: base })} />);
  expect(screen.queryByLabelText("Staff authorization code")).toBeNull();
  expect(screen.queryByRole("button", { name: "Resume answering" })).toBeNull();
  expect(screen.getByText(/Staff cannot resume this session from here/)).toBeVisible();
  expect(screen.getByText(/saved answers and the original deadline are kept/)).toBeVisible();
});

it("does not tell the student to use emergency recovery for a reason that resumes by itself", () => {
  const lost = { ...base, staffChallenge: null, reason: "service-disconnected", suspensions: ["service-disconnected"] };
  render(<SuspensionPanel state={lost} api={api({ ok: true, state: base })} />);
  expect(screen.queryByText(/Staff cannot resume this session/)).toBeNull();
  expect(screen.queryByLabelText("Staff authorization code")).toBeNull();
});

it("leaves a refused sign-in alone to the re-sign-in prompt, and lists it alongside other reasons", () => {
  const refused = { ...base, reason: "sign-in-refused", suspensions: ["sign-in-refused"], staffChallenge: null };
  const { rerender } = render(<SuspensionPanel state={refused} api={api({ ok: true, state: base })} />);
  expect(screen.queryByRole("heading", { name: "Answering is suspended" })).not.toBeInTheDocument();
  rerender(<SuspensionPanel state={{ ...refused, reason: "process-inspection-unavailable", suspensions: ["process-inspection-unavailable", "sign-in-refused"] }} api={api({ ok: true, state: base })} />);
  expect(screen.getByText(/sign in again/i)).toBeVisible();
});

it("shows a staff failure message but never a re-sign-in failure code as staff text", async () => {
  const failing = api({ ok: false, error: "DENIED", retryable: false, detail: "other-account" });
  render(<SuspensionPanel state={base} api={failing} />);
  await userEvent.type(screen.getByLabelText("Staff authorization code"), token);
  await userEvent.click(screen.getByRole("button", { name: "Resume answering" }));
  expect(await screen.findByText(/Staff authorization could not be checked/)).toBeVisible();
});

it("says lost keyboard controls resume by themselves and asks no staff code for them", async () => {
  const lost = { ...base, reason: "required-input-control-failed", suspensions: ["required-input-control-failed"] };
  render(<SuspensionPanel state={lost} api={api({ ok: true, state: base })} />);
  expect(screen.getByText(/keyboard controls that restrict switching applications stopped working/)).toHaveTextContent(/resumes automatically/);
  await userEvent.type(screen.getByLabelText("Staff authorization code"), token);
  expect(screen.getByRole("button", { name: "Resume answering" })).toBeDisabled();
});

it("says in one alert what happened and that work is safe, again only when the reasons change", () => {
  const first = { ...base, suspensions: ["process-inspection-unavailable"] };
  const { rerender } = render(<SuspensionPanel state={first} api={api({ ok: true, state: base })} />);
  const alert = screen.getByRole("alert");
  expect(alert).toHaveTextContent(/^Answering is suspended\s*Forbidden applications could not be checked.*Your answers are saved and the exam clock keeps running/);
  // A later update with the same reasons keeps the same alert, so nothing is spoken again.
  rerender(<SuspensionPanel state={{ ...first, sequence: 7, suspensions: ["process-inspection-unavailable"] }} api={api({ ok: true, state: base })} />);
  expect(screen.getByRole("alert")).toBe(alert);
  rerender(<SuspensionPanel state={{ ...first, sequence: 8, suspensions: ["process-inspection-unavailable", "deadline-expired"] }} api={api({ ok: true, state: base })} />);
  expect(screen.getByRole("alert")).not.toBe(alert);
  expect(screen.getByRole("alert")).toHaveTextContent(/The exam time has ended\./);
});
