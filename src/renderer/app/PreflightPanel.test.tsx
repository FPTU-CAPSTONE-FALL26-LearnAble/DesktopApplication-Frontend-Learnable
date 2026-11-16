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
it("explains policy, preserves unknown warnings, and permits a keyboard recheck only after acknowledgement", async () => {
  const user = userEvent.setup();
  const prepared = result();
  const api = { prepare: vi.fn(async () => prepared), prepareSchedule: vi.fn(), requestEntry: vi.fn(async () => ({ eligible: true, restrictionsEnabled: false as const, admissionAvailable: false as const, preflight: prepared })) };
  const retrieve = vi.fn(async () => ({ keyId: "fixture", payload: "transport-only", signature: "signature" }));
  const { container } = render(<PreflightPanel scope={scope} api={api} retrieve={retrieve} />);
  expect(screen.getByText(/Forced recovery may lose unsaved edits/)).toBeVisible();
  expect(screen.getByText(/permanently clears whatever is on your clipboard/)).toBeVisible();
  expect(screen.getByText(/does not stop photographs/)).toBeVisible();
  expect(screen.getByText(/Do Not Disturb/)).toBeVisible();
  await user.tab(); await user.keyboard("{Enter}");
  expect(await screen.findByText("input-restrictions: unknown")).toBeVisible();
  expect(screen.getByText("Reduced-protection warnings")).toBeVisible();
  const recheck = screen.getByRole("button", { name: /Recheck before entry/ });
  expect(recheck).toBeDisabled();
  await user.tab(); await user.keyboard(" ");
  expect(screen.getByRole("checkbox")).toBeChecked();
  await user.tab(); await user.keyboard("{Enter}");
  await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("No exam was started"));
  expect(recheck).toBeDisabled();
  expect(api.prepare).toHaveBeenCalledWith(scope, { keyId: "fixture", payload: "transport-only", signature: "signature" });
  await expectNoAxeViolations(container);
});
it("blocks unknown required checks and reports service verification failures accessibly", async () => {
  const user = userEvent.setup();
  const api = { prepare: vi.fn(async () => result(true)), prepareSchedule: vi.fn(), requestEntry: vi.fn() };
  let unavailable = false;
  render(<PreflightPanel scope={scope} api={api} retrieve={async () => { if (unavailable) throw new Error("offline"); return { keyId: "fixture", payload: "transport", signature: "sig" }; }} />);
  await user.click(screen.getByRole("button", { name: /Retrieve signed policy/ }));
  await screen.findByText(/Entry blocked/);
  await user.click(screen.getByRole("checkbox"));
  expect(screen.getByRole("button", { name: /Recheck before entry/ })).toBeDisabled();
  unavailable = true;
  await user.click(screen.getByRole("button", { name: /Retrieve signed policy/ }));
  await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Policy verification failed"));
  expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
  expect(api.requestEntry).not.toHaveBeenCalled();
});

it("embedded in another screen: one level below its heading, a focusable heading and no internal identifiers", async () => {
  const api = { prepare: vi.fn(), prepareSchedule: vi.fn(), requestEntry: vi.fn() };
  const scheduleId = "00000000-0000-4000-8000-000000000001";
  const { container } = render(<main><h1>Review the exam rules</h1><PreflightPanel embedded scope={{ scheduleId }} api={api} /></main>);
  expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
  const heading = screen.getByRole("heading", { level: 2, name: "Exam policy and readiness" });
  expect(heading).toHaveAttribute("tabindex", "-1");
  expect(screen.getByRole("region", { name: "Exam policy and readiness" })).toBeInTheDocument();
  expect(container).not.toHaveTextContent(scheduleId);
  await expectNoAxeViolations(container);
});
