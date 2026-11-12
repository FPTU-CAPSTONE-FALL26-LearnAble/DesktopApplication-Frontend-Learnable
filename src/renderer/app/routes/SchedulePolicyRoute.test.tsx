import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router";
import { capabilities, policySchema, type PolicyScope, type PreflightApi, type PreflightResult, type SignedPolicy } from "@shared/contracts/preflight";
import { listTodaySchedules } from "@/api/testDay";
import { scheduleResponse, schedulesProvider } from "@/api/schedulesProviderFixtures";
import { policyResponse, policyWire } from "@/api/policyProviderFixtures";
import { tokenStore } from "@/lib/auth/tokenStore";
import { useAuthStore } from "@/features/auth";
import { expectNoAxeViolations } from "@/shared/ui/testing/expectNoAxeViolations";
import { SchedulePolicyRoute } from "./SchedulePolicyRoute";

afterEach(async () => { cleanup(); vi.unstubAllGlobals(); await tokenStore.clear(); useAuthStore.setState({ user: null }); });

/** Stands in for Electron main. Main-side verification is covered against the same export in src/main. */
function bridge(): PreflightApi & { prepare: ReturnType<typeof vi.fn> } {
  const prepare = vi.fn(async (_scope: PolicyScope, document: SignedPolicy): Promise<PreflightResult> => {
    const policy = policySchema.parse(JSON.parse(document.payload));
    const checks = policy.capabilities.map(c => ({ ...c, status: "unknown" as const, detail: "Unavailable: not implemented. Coverage has not been verified." }));
    return { preflightId: "00000000-0000-4000-8000-000000000000", policy, checks, ready: false,
      warnings: checks.filter(c => !c.required).map(c => `${c.id}: unknown — reduced protection`), expiresAt: policy.expiresAt };
  });
  return { prepare, requestEntry: vi.fn() };
}
function mount(scheduleId: string, api: PreflightApi) {
  useAuthStore.setState({ user: { id: policyWire("ready").candidateId!, fullName: "Student" } as never });
  return render(<MemoryRouter initialEntries={[`/schedules/${scheduleId}/policy`]}><Routes>
    <Route path="/schedules/:scheduleId/policy" element={<SchedulePolicyRoute api={api} />} />
  </Routes></MemoryRouter>);
}

it("reviews the signed policy for a schedule that discovery listed without any enrollment ID", async () => {
  // Discovery supplies schedule identity only; the backend resolves enrollment.
  const discovery = vi.fn();
  for (const page of schedulesProvider.pages) discovery.mockResolvedValueOnce(scheduleResponse(page));
  vi.stubGlobal("fetch", discovery);
  await tokenStore.set("student-token");
  const [schedule] = await listTodaySchedules(new Date(2031, 2, 9));
  expect(schedule.enrollmentId).toBeNull();

  const wire = policyWire("ready");
  const fetcher = vi.fn().mockResolvedValue(policyResponse(wire));
  vi.stubGlobal("fetch", fetcher);
  const api = bridge();
  const user = userEvent.setup();
  const { container } = mount(wire.scheduleId, api);
  expect(screen.getByText(/Review runs outside lockdown/)).toBeVisible();
  expect(screen.getByText(/Schedule:/)).toBeVisible();
  await user.click(screen.getByRole("button", { name: /Retrieve signed policy/ }));

  expect(await screen.findByText(/Entry blocked/)).toBeVisible();
  for (const id of capabilities) expect(screen.getByText(`${id}: unknown`)).toBeVisible();
  expect(screen.getAllByText(/\(required\)/).length).toBeGreaterThan(0);
  expect(screen.getAllByText(/\(optional\)/).length).toBeGreaterThan(0);
  expect(screen.getByText("Reduced-protection warnings")).toBeVisible();
  // Camera and audio stay local: the policy neither carries nor asks for them.
  expect(screen.queryByText(/camera|microphone|speaker/i, { selector: "li" })).toBeNull();
  expect(api.prepare).toHaveBeenCalledWith({ scheduleId: wire.scheduleId, candidateId: wire.candidateId }, JSON.parse(wire.response));
  expect(fetcher).toHaveBeenCalledTimes(1);
  expect(screen.getByRole("button", { name: /Recheck before entry/ })).toBeDisabled();
  await expectNoAxeViolations(container);
});

it.each([
  ["not-checked-in", /not eligible/i],
  ["closed", /not eligible/i],
  ["no-enrollment", /no enrollment/i],
  ["signing-unavailable", /unavailable/i],
  ["anonymous", /sign in again/i],
] as const)("explains the %s outcome accessibly and never asks main to prepare", async (name, message) => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(policyResponse(policyWire(name))));
  const api = bridge();
  const user = userEvent.setup();
  mount(policyWire("ready").scheduleId, api);
  await user.click(screen.getByRole("button", { name: /Retrieve signed policy/ }));
  await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent(message));
  expect(screen.getByRole("status")).toHaveTextContent(/Entry is blocked/);
  expect(api.prepare).not.toHaveBeenCalled();
  expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
});

it("rejects a malformed schedule identity without calling the service", () => {
  const fetcher = vi.fn();
  vi.stubGlobal("fetch", fetcher);
  mount("not-a-uuid", bridge());
  expect(screen.getByRole("alert")).toHaveTextContent(/schedule/i);
  expect(fetcher).not.toHaveBeenCalled();
});

it("requires sign-in before review", () => {
  render(<MemoryRouter initialEntries={["/schedules/x/policy"]}><Routes><Route path="/schedules/:scheduleId/policy" element={<SchedulePolicyRoute api={bridge()} />} /></Routes></MemoryRouter>);
  expect(screen.getByRole("heading", { name: /Sign in/ })).toBeVisible();
});
