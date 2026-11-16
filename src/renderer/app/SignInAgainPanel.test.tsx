import { afterEach, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { LockdownApi, LockdownResult, LockdownState } from "@shared/contracts/lockdown";
import { SignInAgainPanel } from "./SignInAgainPanel";

/** The exam service's recorded login: the re-sign-in at the prompt is an ordinary login. */
declare const __SESSION_PROVIDER_CASES__: { cases: { name: string; status: number; response: string }[] };
const login = __SESSION_PROVIDER_CASES__.cases.find(c => c.name === "login")!;
/** The recorded login with a fresh expiry, since the recording's own expiry has long passed. */
function recordedLogin(change: (data: Record<string, unknown>) => void = () => {}) {
  const body = JSON.parse(login.response);
  body.data.accessTokenExpiresAt = new Date(Date.now() + 15 * 60_000).toISOString();
  change(body.data);
  return body;
}
const issued = recordedLogin().data;

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const held: LockdownState = { phase: "Suspended", sequence: 6, lockdownId: "00000000-0000-4000-8000-000000000001", deviceChallenge: "a".repeat(64), policyChallenge: "b".repeat(64), examId: "exam", candidateId: "candidate", policyId: "policy", policyVersion: 1, demoDeadline: 300000, admission: null, canAnswer: false, reason: "sign-in-refused", suspensions: ["sign-in-refused"], detectedApplications: [], staffChallenge: null, connectivity: "connected", statusChallenge: null, graceEndsAt: null };
function main(...results: LockdownResult[]) {
  const resumeSignIn = vi.fn(async () => results.shift() ?? { ok: true as const, state: { ...held, phase: "Active" as const, canAnswer: true, suspensions: [], reason: null } });
  return { api: { resumeSignIn } as unknown as LockdownApi, resumeSignIn };
}
const loginNetwork = (response: () => Response = () => new Response(JSON.stringify(recordedLogin(data => { data.accessTokenExpiresAt = issued.accessTokenExpiresAt; })), { status: login.status })) => {
  const fetch = vi.fn(async () => response());
  vi.stubGlobal("fetch", fetch);
  return fetch;
};
async function signIn(identifier = "student@example.edu", password = "correct horse") {
  await userEvent.type(screen.getByLabelText("Email or student code"), identifier);
  await userEvent.type(screen.getByLabelText("Password"), password);
  await userEvent.click(screen.getByRole("button", { name: "Sign in and continue" }));
}

it("appears only while the sign-in is refused during an attempt, takes focus and explains the pause once", () => {
  const { api } = main();
  const { rerender } = render(<SignInAgainPanel state={{ ...held, suspensions: ["required-input-control-failed"], reason: "required-input-control-failed" }} api={api} />);
  expect(screen.queryByRole("heading", { name: "Sign in again to continue" })).not.toBeInTheDocument();
  rerender(<SignInAgainPanel state={held} api={api} />);
  const region = screen.getByRole("region", { name: "Sign in again to continue" });
  expect(region).toHaveFocus();
  expect(region).toHaveAccessibleDescription(/answers are kept on this computer.*exam clock keeps running/i);
  expect(screen.queryAllByRole("alert")).toHaveLength(0);
});

it("hands main the issued sign-in and goes away once main keeps it", async () => {
  const fetch = loginNetwork();
  const { api, resumeSignIn } = main();
  render(<SignInAgainPanel state={held} api={api} />);
  await signIn();
  expect(fetch).toHaveBeenCalledOnce();
  expect(resumeSignIn).toHaveBeenCalledWith({ requestId: expect.any(String), lockdownId: held.lockdownId, pair: { accessToken: issued.accessToken, refreshToken: issued.refreshToken, accessTokenExpiresAt: issued.accessTokenExpiresAt } });
  expect(await screen.findByRole("status")).toHaveTextContent(/signed in again/i);
});

it("rejects another account with a clear message, keeps the prompt and lets the student try again", async () => {
  loginNetwork();
  const { api, resumeSignIn } = main({ ok: false, error: "DENIED", retryable: false, detail: "other-account" });
  render(<SignInAgainPanel state={held} api={api} />);
  await signIn("someone-else@example.edu");
  expect(await screen.findByRole("alert")).toHaveTextContent(/different account.*same account you used to start this exam/i);
  expect(screen.getByRole("alert")).toHaveFocus();
  expect(screen.getByLabelText("Password")).toHaveValue("");
  expect(screen.getByLabelText("Email or student code")).toHaveValue("someone-else@example.edu");
  await userEvent.clear(screen.getByLabelText("Email or student code"));
  await signIn();
  expect(resumeSignIn).toHaveBeenCalledTimes(2);
});

it("tells an account that must change its password so and does not admit it", async () => {
  loginNetwork(() => new Response(JSON.stringify(recordedLogin(data => { data.mustChangePassword = true; }))));
  const { api, resumeSignIn } = main();
  render(<SignInAgainPanel state={held} api={api} />);
  await signIn();
  expect(await screen.findByRole("alert")).toHaveTextContent(/needs a new password/i);
  expect(resumeSignIn).not.toHaveBeenCalled();
});

it("tells the student when main finds the account must change its password", async () => {
  loginNetwork();
  const { api } = main({ ok: false, error: "DENIED", retryable: false, detail: "password-change-required" });
  render(<SignInAgainPanel state={held} api={api} />);
  await signIn();
  expect(await screen.findByRole("alert")).toHaveTextContent(/needs a new password/i);
});

it("says the password was wrong without sending anything to main", async () => {
  loginNetwork(() => new Response(JSON.stringify({ success: false, message: "Invalid credentials", data: null, errors: null }), { status: 401 }));
  const { api, resumeSignIn } = main();
  render(<SignInAgainPanel state={held} api={api} />);
  await signIn();
  expect(await screen.findByRole("alert")).toHaveTextContent(/incorrect/i);
  expect(resumeSignIn).not.toHaveBeenCalled();
});

it("lets the spoken confirmation go once it has been read, so it does not stay for the rest of the exam", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  try {
    loginNetwork();
    const { api } = main();
    const { rerender } = render(<SignInAgainPanel state={held} api={api} />);
    await signIn();
    expect(await screen.findByRole("status")).toHaveTextContent(/signed in again/i);
    rerender(<SignInAgainPanel state={{ ...held, phase: "Active", canAnswer: true, suspensions: [], reason: null }} api={api} />);
    await act(() => vi.advanceTimersByTimeAsync(15_000));
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  } finally { vi.useRealTimers(); }
});

it("marks an error with more than colour", async () => {
  loginNetwork();
  const { api } = main({ ok: false, error: "DENIED", retryable: false, detail: "other-account" });
  render(<SignInAgainPanel state={held} api={api} />);
  await signIn();
  expect(await screen.findByRole("alert")).toHaveTextContent(/^Error:/);
});
