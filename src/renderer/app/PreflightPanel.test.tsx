import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { capabilities, type PreflightResult } from "@shared/contracts/preflight";
import { expectNoAxeViolations } from "@/shared/ui/testing/expectNoAxeViolations";
import { PreflightPanel } from "./PreflightPanel";

afterEach(cleanup);
const scope = { examId: "exam-1", candidateId: "candidate-1" };
function result(required = false): PreflightResult {
  const policy = { ...scope, schemaVersion: 1 as const, purpose: "exam-policy" as const, policyId: "policy-1", version: 1, issuedAt: Date.now(), expiresAt: Date.now() + 60000, challenge: "a".repeat(64), profile: "demo" as const, navigation: { app: [], resources: [], api: [], media: [], authentication: [] }, capabilities: capabilities.map(id => ({ id, required })), forbiddenApplications: ["forbidden.exe"], approvedAssistiveTools: ["NVDA"], clipboard: { clearOnEntry: true, allowCopy: false, allowPaste: true, accommodation: "Approved clipboard accommodation" }, exit: { staffAuthorizationRequired: true as const, emergencyDemoExit: true, maxDemoSeconds: 300 as const } };
  return { preflightId: "preflight-1", policy, checks: capabilities.map(id => ({ id, required, status: "unknown", detail: "Unavailable: not implemented" })), ready: !required, warnings: required ? [] : ["input-restrictions: unknown — reduced protection"], expiresAt: policy.expiresAt };
}
it("checks this computer by itself, lists only checks that did not pass, and enters without a separate agreement", async () => {
  const user = userEvent.setup();
  const prepared = result();
  const api = { prepare: vi.fn(async () => prepared), prepareSchedule: vi.fn(), requestEntry: vi.fn(async () => ({ eligible: true, restrictionsEnabled: false as const, admissionAvailable: false as const, preflight: prepared })) };
  const retrieve = vi.fn(async () => ({ keyId: "fixture", payload: "transport-only", signature: "signature" }));
  const { container } = render(<PreflightPanel scope={scope} api={api} retrieve={retrieve} />);
  expect(screen.getByText(/Your clipboard is cleared when you enter/)).toBeVisible();
  expect(screen.getByText(/Phone photos are not blocked/)).toBeVisible();
  expect(screen.getByText(/Do Not Disturb/)).toBeVisible();
  // No button to start the check: it runs as soon as the rules are shown.
  await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("This computer is ready."));
  expect(api.prepare).toHaveBeenCalledWith(scope, { keyId: "fixture", payload: "transport-only", signature: "signature" });
  expect(screen.getAllByRole("listitem").every(item => (item.textContent ?? "").length < 120)).toBe(true);
  expect(screen.getByText("Blocking shortcuts that switch apps: could not be checked.")).toBeVisible();
  expect(screen.getByText("Close these apps first: forbidden.exe.")).toBeVisible();
  expect(screen.getByText("You may use: NVDA.")).toBeVisible();
  expect(screen.getByText(/Demo only: press Ctrl\+Alt\+Shift\+F12/)).toBeVisible();
  expect(container).not.toHaveTextContent(/input-restrictions|policy-1|exam-1|candidate-1|navigation/);
  // Entering is the agreement: no checkbox, just the sentence before the button.
  expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
  expect(screen.getByText("By entering, you agree to these rules.")).toBeVisible();
  const enter = screen.getByRole("button", { name: "Check again (preview)" });
  expect(enter).toBeEnabled();
  await user.click(enter);
  await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("This preview does not start an exam."));
  expect(enter).toBeDisabled();
  await expectNoAxeViolations(container);
});

it("hands the checked computer to entry when Enter exam is pressed", async () => {
  const user = userEvent.setup();
  const prepared = result();
  const onEntry = vi.fn(async () => {});
  render(<PreflightPanel scope={scope} api={{ prepare: vi.fn(async () => prepared), prepareSchedule: vi.fn(), requestEntry: vi.fn() }}
    retrieve={async () => ({ keyId: "fixture", payload: "p", signature: "s" })} onEntry={onEntry} />);
  await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("This computer is ready. Press Enter exam to start."));
  await user.click(screen.getByRole("button", { name: "Enter exam" }));
  expect(onEntry).toHaveBeenCalledWith(prepared);
});

it("embedded with the host's Enter exam: shows no button of its own and enters through the host", async () => {
  const prepared = result();
  const onEntry = vi.fn(async () => {});
  const entry: { current: (() => void) | null } = { current: null };
  render(<PreflightPanel embedded entry={entry} scope={scope} api={{ prepare: vi.fn(async () => prepared), prepareSchedule: vi.fn(), requestEntry: vi.fn() }}
    retrieve={async () => ({ keyId: "fixture", payload: "p", signature: "s" })} onEntry={onEntry} />);
  await waitFor(() => expect(entry.current).not.toBeNull());
  expect(screen.getByText("By entering, you agree to these rules.")).toBeVisible();
  expect(screen.queryByRole("button", { name: "Enter exam" })).not.toBeInTheDocument();
  entry.current!();
  await waitFor(() => expect(onEntry).toHaveBeenCalledWith(prepared));
  // Entered once: the host's button cannot enter again.
  await waitFor(() => expect(entry.current).toBeNull());
});

it("checks again by itself once a check runs out", async () => {
  const short = { ...result(), expiresAt: Date.now() + 1200 };
  const api = { prepare: vi.fn(async () => ({ ...short, expiresAt: api.prepare.mock.calls.length > 1 ? Date.now() + 60_000 : short.expiresAt })), prepareSchedule: vi.fn(), requestEntry: vi.fn() };
  render(<PreflightPanel scope={scope} api={api} retrieve={async () => ({ keyId: "fixture", payload: "p", signature: "s" })} />);
  await waitFor(() => expect(api.prepare).toHaveBeenCalledTimes(1));
  await waitFor(() => expect(api.prepare).toHaveBeenCalledTimes(2), { timeout: 4000 });
  await waitFor(() => expect(screen.getByRole("button", { name: "Check again (preview)" })).toBeEnabled());
});

it("blocks when a required check did not pass and offers Check again after a failed load", async () => {
  const user = userEvent.setup();
  const api = { prepare: vi.fn(async () => result(true)), prepareSchedule: vi.fn(), requestEntry: vi.fn() };
  let unavailable = false;
  render(<PreflightPanel scope={scope} api={api} retrieve={async () => { if (unavailable) throw new Error("offline"); return { keyId: "fixture", payload: "transport", signature: "sig" }; }} />);
  await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent(`You cannot enter yet. ${capabilities.length} checks need attention.`));
  expect(screen.getByText("Fix these, then check again:")).toBeVisible();
  expect(screen.queryByRole("button", { name: /Enter exam|preview/ })).not.toBeInTheDocument();
  unavailable = true;
  await user.click(screen.getByRole("button", { name: "Check again" }));
  await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("The exam rules could not be loaded. Try again."));
  expect(screen.getByRole("button", { name: "Check again" })).toBeEnabled();
  expect(api.requestEntry).not.toHaveBeenCalled();
});

it("embedded in another screen: one level below its heading, a focusable heading and no internal identifiers", async () => {
  const api = { prepare: vi.fn(), prepareSchedule: vi.fn(async () => ({ ok: false as const, reason: "unavailable" as const })), requestEntry: vi.fn() };
  const scheduleId = "00000000-0000-4000-8000-000000000001";
  const { container } = render(<main><h1>Review the exam rules</h1><PreflightPanel embedded scope={{ scheduleId }} api={api} /></main>);
  expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
  const heading = screen.getByRole("heading", { level: 2, name: "Exam rules" });
  expect(heading).toHaveAttribute("tabindex", "-1");
  expect(screen.getByRole("heading", { level: 3, name: "Computer check" })).toBeInTheDocument();
  expect(screen.getByRole("region", { name: "Exam rules" })).toBeInTheDocument();
  await waitFor(() => expect(api.prepareSchedule).toHaveBeenCalledWith({ scheduleId }));
  expect(container).not.toHaveTextContent(scheduleId);
  await expectNoAxeViolations(container);
});
