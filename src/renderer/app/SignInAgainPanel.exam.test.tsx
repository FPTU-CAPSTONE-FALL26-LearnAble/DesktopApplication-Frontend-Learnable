import "fake-indexeddb/auto";
import { afterEach, expect, it, vi } from "vitest";
import { useEffect, useState } from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import userEvent from "@testing-library/user-event";
import type { LockdownApi, LockdownResult, LockdownState } from "@shared/contracts/lockdown";
import { ExamRoute } from "@/features/exam-taking";
import { SignInAgainPanel } from "./SignInAgainPanel";

/**
 * The exam window over recorded exam-service responses (the attempt, the save, the refusal of an expired access token
 * and the login), with main's sign-in session and lockdown behind the bridge. Main's own refusal handling and its
 * check of who signed in again are covered in main's tests; here main is reduced to what the exam window sees.
 */
declare const __ATTEMPT_PROVIDER_CASES__: { cases: { name: string; response: string }[] };
declare const __AUTH_PROVIDER_CASES__: { failures: { name: string; status: number; response: string }[] };
declare const __SESSION_PROVIDER_CASES__: { cases: { name: string; status: number; response: string }[] };
const attempt = (name: string) => __ATTEMPT_PROVIDER_CASES__.cases.find(c => c.name === name)!;
const expired = __AUTH_PROVIDER_CASES__.failures.find(c => c.name === "expired-me")!;
const recordedLogin = __SESSION_PROVIDER_CASES__.cases.find(c => c.name === "login")!;
afterEach(() => { cleanup(); localStorage.clear(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

const lockdownId = "00000000-0000-4000-8000-000000000001";
const active: LockdownState = { phase: "Active", sequence: 1, lockdownId, deviceChallenge: null, policyChallenge: null, examId: null, candidateId: "student", policyId: null, policyVersion: null, demoDeadline: null, admission: null, canAnswer: true, reason: null, suspensions: [], detectedApplications: [], staffChallenge: null, connectivity: "connected", statusChallenge: null, graceEndsAt: null };

async function signInAs(identifier: string, password: string) {
  const field = screen.getByLabelText("Email or student code");
  await userEvent.clear(field);
  await userEvent.type(field, identifier);
  await userEvent.type(screen.getByLabelText("Password"), password);
  await userEvent.click(screen.getByRole("button", { name: "Sign in and continue" }));
}

it("pauses for a re-sign-in when renewal is refused mid-attempt, rejects another account, and delivers the kept answer once the same student signs in", async () => {
  const created = attempt("single-created"), save = attempt("single-save");
  const data = JSON.parse(created.response).data;
  const [first] = data.questions[0].options;

  // The exam service: any account can log in; protected routes accept only the latest access token it issued.
  let accepted = "access-1";
  const delivered: { bearer: string; option: string }[] = [];
  vi.stubGlobal("fetch", vi.fn<typeof fetch>(async (url, init) => {
    if (String(url).endsWith("/auth/login")) {
      const { identifier } = JSON.parse(String(init?.body));
      const body = JSON.parse(recordedLogin.response);
      body.data = { ...body.data, accessToken: `access-for-${identifier}`, refreshToken: `refresh-for-${identifier}`, accessTokenExpiresAt: new Date(Date.now() + 15 * 60_000).toISOString() };
      return new Response(JSON.stringify(body), { status: recordedLogin.status });
    }
    const authorization = new Headers(init?.headers).get("Authorization");
    if (authorization !== `Bearer ${accepted}`) return new Response(expired.response || null, { status: expired.status });
    if (init?.method !== "PUT") return new Response(created.response);
    const sent = JSON.parse(String(init.body));
    delivered.push({ bearer: authorization, option: sent.answer.selectedOptionIds[0] });
    const ack = JSON.parse(save.response);
    ack.data = { ...ack.data, operationId: sent.operationId, acceptedRevision: sent.revision };
    return new Response(JSON.stringify(ack));
  }));

  // Main: the refresh token was revoked, so renewal is refused and the admitted attempt holds the sign-in.
  const lockdown = { state: active, listeners: new Set<(state: LockdownState) => void>() };
  const publish = (next: LockdownState) => { lockdown.state = next; for (const listener of lockdown.listeners) listener(next); };
  let current = "access-1";
  const renewToken = vi.fn(async () => {
    if (!lockdown.state.suspensions.includes("sign-in-refused")) {
      publish({ ...lockdown.state, phase: "Suspended", canAnswer: false, reason: "sign-in-refused", suspensions: ["sign-in-refused"], sequence: lockdown.state.sequence + 1 });
    }
    return { kind: "held" };
  });
  const resumeSignIn = vi.fn(async ({ pair }: { pair: { accessToken: string } }): Promise<LockdownResult> => {
    if (pair.accessToken !== "access-for-student@example.edu") return { ok: false, error: "DENIED", retryable: false, detail: "other-account" };
    current = accepted = pair.accessToken;
    publish({ ...active, sequence: lockdown.state.sequence + 1 });
    return { ok: true, state: lockdown.state };
  });
  const clearToken = vi.fn();
  vi.stubGlobal("learnable", { readToken: async () => current, writeToken: vi.fn(), renewToken, clearToken });
  const api = { resumeSignIn } as unknown as LockdownApi;

  function Exam() {
    const [state, setState] = useState(lockdown.state);
    useEffect(() => { lockdown.listeners.add(setState); return () => { lockdown.listeners.delete(setState); }; }, []);
    return <><SignInAgainPanel state={state} api={api} /><ExamRoute backendAttempt candidateId="student" answeringAllowed={state.canAnswer} /></>;
  }
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  try {
    render(<QueryClientProvider client={client}><MemoryRouter initialEntries={[`/thi/${data.attemptId}`]}><Routes>
      <Route path="/thi/:attemptId" element={<Exam />} />
      <Route path="*" element={<p>Sign-in screen</p>} />
    </Routes></MemoryRouter></QueryClientProvider>);
    await screen.findByText("Answers saved");
    await userEvent.click(screen.getByRole("button", { name: "Next" }));

    // The access token expires and the exam service refuses to renew it while the student answers.
    accepted = "only-a-renewed-token";
    await userEvent.click(screen.getByRole("radio", { name: first.content }));
    const prompt = await screen.findByRole("region", { name: "Sign in again to continue" });
    expect(prompt).toHaveFocus();
    expect(screen.getByRole("radio", { name: first.content })).toBeChecked();
    expect(delivered).toEqual([]);
    // The deadline stays on screen while the student signs in again.
    expect(document.querySelector(`time[datetime="${data.deadlineAt}"]`)).toBeInTheDocument();

    // Another account is rejected; the prompt stays and nothing is sent under it.
    await signInAs("someone-else@example.edu", "their password");
    expect(await screen.findByRole("alert")).toHaveTextContent(/different account/i);
    expect(screen.getByRole("region", { name: "Sign in again to continue" })).toBeInTheDocument();
    expect(delivered).toEqual([]);

    // The admitted student signs in again: the kept answer is delivered under the new sign-in.
    await signInAs("student@example.edu", "my password");
    expect(await screen.findByText("Answers saved", undefined, { timeout: 15_000 })).toBeInTheDocument();
    expect(delivered).toEqual([{ bearer: "Bearer access-for-student@example.edu", option: first.optionId }]);
    expect(screen.queryByRole("region", { name: "Sign in again to continue" })).not.toBeInTheDocument();
    expect(screen.queryByText("Sign-in screen")).not.toBeInTheDocument();
    expect(clearToken).not.toHaveBeenCalled();
    expect(document.querySelector(`time[datetime="${data.deadlineAt}"]`)).toBeInTheDocument();
  } finally { client.clear(); }
}, 30_000);
