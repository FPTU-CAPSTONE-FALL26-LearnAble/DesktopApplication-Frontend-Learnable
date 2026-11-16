import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { capabilities, type PreflightApi, type PreflightResult, type ScheduleRefusal, type ScheduleReviewOutcome } from "@shared/contracts/preflight";
import { useAuthStore } from "@/features/auth";
import { expectNoAxeViolations } from "@/shared/ui/testing/expectNoAxeViolations";
import { SchedulePolicyRoute } from "./SchedulePolicyRoute";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); useAuthStore.setState({ user: null }); });
const scheduleId = "11111111-1111-4111-8111-111111111111";

function review(outcome: ScheduleReviewOutcome): PreflightApi & { prepareSchedule: ReturnType<typeof vi.fn>; prepare: ReturnType<typeof vi.fn> } {
  return { prepare: vi.fn(), prepareSchedule: vi.fn(async () => outcome), requestEntry: vi.fn() };
}
function ready(): PreflightResult {
  const policy = {
    schemaVersion: 2 as const, authority: "main-local" as const, purpose: "exam-policy" as const, scheduleId, enrollmentId: "22222222-2222-4222-8222-222222222222",
    candidateId: "33333333-3333-4333-8333-333333333333", policyId: "local-default", version: 1, issuedAt: 1, expiresAt: Date.now() + 300_000, challenge: "a".repeat(64), profile: "student-owned" as const,
    navigation: { app: [], resources: [], api: [], media: [], authentication: [] }, capabilities: capabilities.map(id => ({ id, required: id === "input-restrictions" })),
    forbiddenApplications: [], approvedAssistiveTools: [], clipboard: { clearOnEntry: true, allowCopy: false, allowPaste: false, accommodation: "" },
    exit: { staffAuthorizationRequired: true as const, emergencyDemoExit: false, maxDemoSeconds: 300 as const },
  };
  const checks = policy.capabilities.map(c => ({ ...c, status: "unknown" as const, detail: "Unavailable: not implemented. Coverage has not been verified." }));
  return { preflightId: "00000000-0000-4000-8000-000000000000", policy, checks, ready: false, warnings: checks.filter(c => !c.required).map(c => `${c.id}: unknown — reduced protection`), expiresAt: policy.expiresAt };
}
function mount(id: string, api: PreflightApi) {
  useAuthStore.setState({ user: { id: "33333333-3333-4333-8333-333333333333", fullName: "Student" } as never });
  return render(<MemoryRouter initialEntries={[`/schedules/${id}/policy`]}><Routes>
    <Route path="/schedules/:scheduleId/policy" element={<SchedulePolicyRoute api={api} />} />
  </Routes></MemoryRouter>);
}

it("checks a schedule through main, lists only the checks that did not pass, and names no identifiers", async () => {
  const fetcher = vi.fn();
  vi.stubGlobal("fetch", fetcher);
  const api = review({ ok: true, preflight: ready() });
  const { container } = mount(scheduleId, api);
  expect(screen.getByRole("heading", { level: 1, name: "Exam rules" })).toBeVisible();
  expect(screen.getByRole("heading", { level: 2, name: "Computer check" })).toBeVisible();
  await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("You cannot enter yet. 1 check needs attention."));
  // One required check did not pass; every other one is optional and only reduces protection.
  expect(screen.getByText("Fix these, then check again:")).toBeVisible();
  expect(screen.getByText("Blocking shortcuts that switch apps: could not be checked.")).toBeVisible();
  expect(screen.getByText("Not available on this computer. You can still enter:")).toBeVisible();
  expect(screen.getAllByText(/: could not be checked\.$/)).toHaveLength(capabilities.length);
  expect(container).not.toHaveTextContent(scheduleId);
  expect(screen.queryByText(/camera|microphone|speaker/i, { selector: "li" })).toBeNull();
  expect(api.prepareSchedule).toHaveBeenCalledWith({ scheduleId });
  expect(api.prepare).not.toHaveBeenCalled();
  // The renderer never calls the backend for a policy.
  expect(fetcher).not.toHaveBeenCalled();
  // Not ready: no way in, only a fresh check.
  expect(screen.queryByRole("button", { name: /preview/ })).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Check again" })).toBeEnabled();
  await expectNoAxeViolations(container);
});

it.each([
  ["ineligible", /cannot enter this exam now/i],
  ["not-found", /not enrolled/i],
  ["unauthorized", /sign in again/i],
  ["unavailable", /could not be reached/i],
] as [ScheduleRefusal, RegExp][])("explains a %s refusal accessibly and offers no readiness result", async (reason, message) => {
  const api = review({ ok: false, reason });
  mount(scheduleId, api);
  await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent(message));
  expect(screen.queryByRole("button", { name: /preview|Enter exam/ })).not.toBeInTheDocument();
});

it("rejects a malformed schedule identity without asking main", () => {
  const api = review({ ok: false, reason: "unavailable" });
  mount("not-a-uuid", api);
  expect(screen.getByRole("alert")).toHaveTextContent(/schedule/i);
  expect(api.prepareSchedule).not.toHaveBeenCalled();
});

it("requires sign-in before review", () => {
  render(<MemoryRouter initialEntries={["/schedules/x/policy"]}><Routes><Route path="/schedules/:scheduleId/policy" element={<SchedulePolicyRoute api={review({ ok: false, reason: "unavailable" })} />} /></Routes></MemoryRouter>);
  expect(screen.getByRole("heading", { name: /Sign in/ })).toBeVisible();
});
