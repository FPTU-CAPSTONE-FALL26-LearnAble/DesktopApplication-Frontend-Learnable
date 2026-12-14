import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { capabilities, type PreflightResult } from "@shared/contracts/preflight";
import { expectNoAxeViolations } from "@/shared/ui/testing/expectNoAxeViolations";
import { setLocale } from "@/shared/strings/catalog";
import { PreflightPanel } from "./PreflightPanel";

afterEach(cleanup);
const scope = { scheduleId: "00000000-0000-4000-8000-0000000000aa" };
const ids = { scheduleId: "exam-1", enrollmentId: "enrollment-1", candidateId: "candidate-1" };
const ok = (preflight: PreflightResult) => ({ ok: true as const, preflight });
function result(required = false): PreflightResult {
  const policy = { ...ids, schemaVersion: 2 as const, authority: "main-local" as const, purpose: "exam-policy" as const, policyId: "policy-1", version: 1, issuedAt: Date.now(), expiresAt: Date.now() + 60000, challenge: "a".repeat(64), navigation: { app: [], resources: [], api: [], media: [], authentication: [] }, capabilities: capabilities.map(id => ({ id, required })), forbiddenApplications: ["forbidden.exe"], approvedAssistiveTools: ["NVDA"], clipboard: { clearOnEntry: true, allowCopy: false, allowPaste: true, accommodation: "Approved clipboard accommodation" }, exit: { staffAuthorizationRequired: true as const, emergencyExit: true as const } };
  return { preflightId: "preflight-1", policy, checks: capabilities.map(id => ({ id, required, status: "unknown", detail: "Unavailable: not implemented" })), ready: !required, warnings: required ? [] : ["input-restrictions: unknown — reduced protection"], expiresAt: policy.expiresAt };
}
it("checks this computer by itself, lists only checks that did not pass, and enters without a separate agreement", async () => {
  const user = userEvent.setup();
  const prepared = result();
  const api = { prepareSchedule: vi.fn(async () => ok(prepared)), requestEntry: vi.fn(async () => ({ eligible: true, restrictionsEnabled: false as const, admissionAvailable: false as const, preflight: prepared })) };
  const { container } = render(<PreflightPanel scope={scope} api={api} />);
  expect(screen.getByText(/Your clipboard is cleared when you enter/)).toBeVisible();
  expect(screen.getByText(/Phone photos are not blocked/)).toBeVisible();
  expect(screen.getByText(/Do Not Disturb/)).toBeVisible();
  // No button to start the check: it runs as soon as the rules are shown.
  await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("This computer is ready."));
  expect(api.prepareSchedule).toHaveBeenCalledWith(scope);
  expect(screen.getAllByRole("listitem").every(item => (item.textContent ?? "").length < 120)).toBe(true);
  expect(screen.getByText("Blocking shortcuts that switch apps: could not be checked.")).toBeVisible();
  expect(screen.getByText("Close these apps first: forbidden.exe.")).toBeVisible();
  expect(screen.getByText("You may use: NVDA.")).toBeVisible();
  expect(screen.getByText(/Emergency exit: Ctrl\+Alt\+Shift\+F12 leaves at once/)).toBeVisible();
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
  render(<PreflightPanel scope={scope} api={{ prepareSchedule: vi.fn(async () => ok(prepared)), requestEntry: vi.fn() }}
    onEntry={onEntry} />);
  await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("This computer is ready. Press Enter exam to start."));
  await user.click(screen.getByRole("button", { name: "Enter exam" }));
  expect(onEntry).toHaveBeenCalledWith(prepared);
});

it("embedded with the host's Enter exam: shows no button of its own and enters through the host", async () => {
  const prepared = result();
  const onEntry = vi.fn(async () => {});
  const entry: { current: (() => void) | null } = { current: null };
  render(<PreflightPanel embedded entry={entry} scope={scope} api={{ prepareSchedule: vi.fn(async () => ok(prepared)), requestEntry: vi.fn() }}
    onEntry={onEntry} />);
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
  const api = { prepareSchedule: vi.fn(async () => ok({ ...short, expiresAt: api.prepareSchedule.mock.calls.length > 1 ? Date.now() + 60_000 : short.expiresAt })), requestEntry: vi.fn() };
  render(<PreflightPanel scope={scope} api={api} />);
  await waitFor(() => expect(api.prepareSchedule).toHaveBeenCalledTimes(1));
  await waitFor(() => expect(api.prepareSchedule).toHaveBeenCalledTimes(2), { timeout: 4000 });
  await waitFor(() => expect(screen.getByRole("button", { name: "Check again (preview)" })).toBeEnabled());
});

it("blocks when a required check did not pass and offers Check again after a failed load", async () => {
  const user = userEvent.setup();
  let unavailable = false;
  const api = { prepareSchedule: vi.fn(async () => { if (unavailable) throw new Error("offline"); return ok(result(true)); }), requestEntry: vi.fn() };
  render(<PreflightPanel scope={scope} api={api} />);
  await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent(`You cannot enter yet. ${capabilities.length} checks need attention.`));
  expect(screen.getByText("Fix these, then check again:")).toBeVisible();
  expect(screen.queryByRole("button", { name: /Enter exam|preview/ })).not.toBeInTheDocument();
  unavailable = true;
  await user.click(screen.getByRole("button", { name: "Check again" }));
  await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("This computer could not be checked. Try again."));
  expect(screen.getByRole("button", { name: "Check again" })).toBeEnabled();
  expect(api.requestEntry).not.toHaveBeenCalled();
});

it("embedded in another screen: one level below its heading, a focusable heading and no internal identifiers", async () => {
  const api = { prepareSchedule: vi.fn(async () => ({ ok: false as const, reason: "unavailable" as const })), requestEntry: vi.fn() };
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

describe("a forbidden application", () => {
  afterEach(() => setLocale("en"));
  const found = (applications?: readonly string[]): PreflightResult => {
    const base = result(true);
    return {
      ...base, ready: false,
      checks: base.checks.map(check => check.id === "forbidden-applications"
        ? { ...check, status: "fail" as const, forbidden: true, detail: "Close game.exe yourself, then check again. (main, English)", ...(applications && { applications }) }
        : { ...check, status: "pass" as const }),
    };
  };
  const show = (preflight: PreflightResult) =>
    render(<PreflightPanel scope={scope} api={{ prepareSchedule: vi.fn(async () => ok(preflight)), requestEntry: vi.fn() }} />);

  it("is named from the apps main found, in the student's language, never main's own English", async () => {
    setLocale("vi");
    const { container } = show(found(["game.exe", "chat.exe"]));
    await waitFor(() => expect(screen.getByText(/^Ứng dụng bị cấm: /)).toBeVisible());
    expect(screen.getByText(/^Ứng dụng bị cấm: /)).toHaveTextContent("game.exe, chat.exe");
    expect(container).not.toHaveTextContent("(main, English)");
  });

  it("reads the same as before in English", async () => {
    show(found(["game.exe"]));
    await waitFor(() => expect(screen.getByText(/^Blocked apps: /)).toHaveTextContent(
      "Blocked apps: Close game.exe yourself, then check again. The exam app does not close applications for you.",
    ));
  });

  it("without the app names, says it was found and to ask the invigilator", async () => {
    show(found());
    await waitFor(() => expect(screen.getByText("Blocked apps: found. Ask the invigilator.")).toBeVisible());
  });
});
