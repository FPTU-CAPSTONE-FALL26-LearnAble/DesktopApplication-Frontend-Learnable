import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { z } from "zod";
import { authProvider, wireResponse } from "@/api/authProviderFixtures";
import { request } from "@/api/client";
import { openAnswerStorage } from "@/lib/autosave/answerStorage";
import { tokenStore } from "@/lib/auth/tokenStore";
import { useAuthStore, initializeAuth, signIn } from "@/features/auth";
import { SignInRoute } from "./SignInRoute";
import { testDay } from "@/strings";
import { initialState } from "../machine/types";
import { testDayStore } from "../store/testDayStore";
import type { RenewalOutcome, SignInPair } from "@shared/contracts/auth";
const pairFor = (accessToken: string) => ({ accessToken, refreshToken: `${accessToken}-refresh`, accessTokenExpiresAt: new Date(Date.now() + 15 * 60_000).toISOString() });

const controller = vi.hoisted(() => ({ signedIn: vi.fn(), retryLoad: vi.fn() }));
vi.mock("../runtime", () => ({ testDayController: controller }));

const sample = authProvider.cases.find((entry) => entry.name === "Student-code")!;
const identity = z.object({ data: z.object({ userId: z.string() }) }).parse(sample.me.response).data;
let savedToken: string | null;
const bridge = {
  readToken: vi.fn(async () => savedToken),
  writeToken: vi.fn(async (pair: SignInPair) => { savedToken = pair.accessToken; }),
  renewToken: vi.fn(async (): Promise<RenewalOutcome> => ({ kind: "refused" })),
  clearToken: vi.fn(async () => { savedToken = null; }),
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(authProvider.capturedAt);
  savedToken = null;
  localStorage.clear();
  vi.stubGlobal("learnable", bridge);
  useAuthStore.setState({ user: null, passwordChangeRequired: false, signInEnded: false });
  testDayStore.setState({ state: initialState });
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });

function replayStudent() {
  const fetcher = vi.fn().mockResolvedValueOnce(wireResponse(sample.login)).mockResolvedValueOnce(wireResponse(sample.me));
  vi.stubGlobal("fetch", fetcher);
  return fetcher;
}
function showSignIn() {
  render(<QueryClientProvider client={new QueryClient()}><MemoryRouter><SignInRoute /></MemoryRouter></QueryClientProvider>);
  // Not offered when the last sign-in ended: the form is open already.
  const usePassword = screen.queryByRole("button", { name: testDay.faceSignIn.usePassword });
  if (usePassword) fireEvent.click(usePassword);
  fireEvent.change(screen.getByLabelText(testDay.signIn.email), { target: { value: sample.login.body.identifier } });
  fireEvent.change(screen.getByLabelText(testDay.signIn.password), { target: { value: sample.login.body.password } });
  fireEvent.submit(document.getElementById("signin")!);
}

describe("sign-in with provider responses and protected storage", () => {
  it("signs in using a student code and passes the validated student to the flow", async () => {
    replayStudent();
    showSignIn();
    await waitFor(() => expect(controller.signedIn).toHaveBeenCalledOnce());
    expect(useAuthStore.getState().user?.id).toBe(identity.userId);
    // Main receives the whole issued pair, refresh token included, and keeps it from then on.
    const issued = (sample.login.response as { data: SignInPair }).data;
    expect(bridge.writeToken).toHaveBeenCalledWith({ accessToken: issued.accessToken, refreshToken: issued.refreshToken, accessTokenExpiresAt: issued.accessTokenExpiresAt });
    expect(savedToken).toBeTruthy();
    expect(localStorage.getItem("learnable.auth.token")).toBeNull();
    expect(localStorage.getItem("learnable.auth.user")).toBeNull();
  });

  it("offers the password change for an account that requires it, stores nothing and never loads schedules", async () => {
    const body = structuredClone(sample.login.response) as { data: Record<string, unknown> };
    body.data.mustChangePassword = true;
    const fetcher = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify(body), { status: 200 }));
    vi.stubGlobal("fetch", fetcher);
    showSignIn();
    expect(await screen.findByRole("heading", { level: 1, name: testDay.changePassword.title })).toHaveFocus();
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(controller.signedIn).not.toHaveBeenCalled();
    expect(bridge.writeToken).not.toHaveBeenCalled();
    expect(useAuthStore.getState().user).toBeNull();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("explains a password change the server required after an earlier sign-in", async () => {
    useAuthStore.setState({ passwordChangeRequired: true });
    render(<QueryClientProvider client={new QueryClient()}><MemoryRouter><SignInRoute /></MemoryRouter></QueryClientProvider>);
    expect(document.getElementById("signin-server-error")).toHaveTextContent(testDay.signIn.errPasswordChange);
  });

  it("outside an attempt, a refused renewal ends the sign-in and the sign-in screen asks the student to sign in again", async () => {
    savedToken = "access-1";
    useAuthStore.setState({ user: { id: identity.userId, fullName: "Student", email: "s@example.edu", role: "student" } });
    // Main's session found the refresh token refused, nothing held it, so it cleared the vault.
    bridge.renewToken.mockImplementationOnce(async () => { savedToken = null; return { kind: "refused" }; });
    vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 401 })));
    await expect(request("/me/exam-schedules", z.unknown())).rejects.toMatchObject({ detail: { kind: "unauthorized" } });
    await waitFor(() => expect(useAuthStore.getState().user).toBeNull());
    expect(useAuthStore.getState().signInEnded).toBe(true);
    showSignIn();
    expect(document.getElementById("signin-server-error")).toHaveTextContent(testDay.signIn.errSignInEnded);
    // A fresh sign-in clears the explanation.
    replayStudent();
    await signIn({ email: "s@example.edu", password: "test" });
    expect(useAuthStore.getState().signInEnded).toBe(false);
  });

  it("shows secure-storage failure and keeps pending answers without entering the flow", async () => {
    const answers = await openAnswerStorage(identity.userId, "contract-attempt");
    const answer = { key: "contract-answer", candidateId: identity.userId, sessionId: "contract-attempt", questionId: "question", optionId: "option", updatedAt: authProvider.capturedAt, revision: "revision", synced: 0 as const };
    await answers.put(answer);
    bridge.writeToken.mockRejectedValueOnce(new Error("protected storage unavailable"));
    replayStudent();
    showSignIn();
    expect(await screen.findByText(new RegExp(testDay.signIn.errStorage))).toBeInTheDocument();
    expect(controller.signedIn).not.toHaveBeenCalled();
    expect(useAuthStore.getState().user).toBeNull();
    expect(await answers.read()).toEqual([answer]);
    expect(screen.getByLabelText(testDay.signIn.password)).toHaveValue("");
    expect(document.getElementById("signin-server-error")).toHaveFocus();
    answers.close();
  });

  it.each([
    ["invalid-credentials", "errInvalid"],
    ["validation", "errValidation"],
  ] as const)("shows the provider's %s failure", async (name, message) => {
    const sample = authProvider.failures.find((entry) => entry.name === name)!;
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(wireResponse(sample)));
    showSignIn();
    expect(await screen.findByText(new RegExp(testDay.signIn[message]))).toBeInTheDocument();
    expect(bridge.writeToken).not.toHaveBeenCalled();
    expect(controller.signedIn).not.toHaveBeenCalled();
  });

  it("shows a role failure for a lecturer", async () => {
    const lecturer = authProvider.cases.find((entry) => entry.name === "Lecturer-code")!;
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(wireResponse(lecturer.login)));
    showSignIn();
    expect(await screen.findByText(new RegExp(testDay.signIn.errStudent))).toBeInTheDocument();
    expect(bridge.writeToken).not.toHaveBeenCalled();
    expect(controller.signedIn).not.toHaveBeenCalled();
  });

  it.each(["network", "malformed"] as const)("shows %s failure without publishing identity", async (failure) => {
    const fetcher = vi.fn();
    if (failure === "network") fetcher.mockRejectedValue(new TypeError("offline"));
    else fetcher.mockResolvedValue(Response.json({ token: "old-desktop-shape", user: {} }));
    vi.stubGlobal("fetch", fetcher);
    showSignIn();
    const message = failure === "network" ? testDay.signIn.errNetwork : testDay.signIn.errResponse;
    expect(await screen.findByText(new RegExp(message))).toBeInTheDocument();
    expect(useAuthStore.getState().user).toBeNull();
    expect(bridge.writeToken).not.toHaveBeenCalled();
    expect(controller.signedIn).not.toHaveBeenCalled();
  });

  it("restores identity from /me rather than persisted profile metadata", async () => {
    await tokenStore.set(pairFor("stored-test-token"));
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(wireResponse(sample.me)));
    await initializeAuth();
    expect(useAuthStore.getState().user?.id).toBe(identity.userId);
  });

  it("clears invalid authentication on restart and requires sign-in", async () => {
    const answers = await openAnswerStorage(identity.userId, "expired-session-attempt");
    const pending = { key: "expired-session-answer", candidateId: identity.userId, sessionId: "expired-session-attempt", questionId: "question", optionId: "option", updatedAt: authProvider.capturedAt, revision: "revision", synced: 0 as const };
    await answers.put(pending);
    await tokenStore.set(pairFor("expired-test-token"));
    const invalid = authProvider.failures.find((entry) => entry.name === "invalid-me")!;
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(wireResponse(invalid)));
    await initializeAuth();
    expect(useAuthStore.getState().user).toBeNull();
    expect(savedToken).toBeNull();
    expect(await answers.read()).toEqual([pending]);
    answers.close();
  });

  it("requires sign-in after a protected request rejects the session", async () => {
    replayStudent();
    await signIn({ email: sample.login.body.identifier, password: sample.login.body.password });
    const invalid = authProvider.failures.find((entry) => entry.name === "invalid-me")!;
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(wireResponse(invalid)));
    await expect(request("/auth/me", z.unknown(), { envelope: true })).rejects.toMatchObject({ detail: { kind: "unauthorized" } });
    await waitFor(() => expect(useAuthStore.getState().user).toBeNull());
  });

  it("does not let a delayed rejection for an older token invalidate a newer sign-in", async () => {
    await tokenStore.set(pairFor("previous-session-token"));
    let respond!: (response: Response) => void;
    vi.stubGlobal("fetch", vi.fn().mockImplementationOnce(() => new Promise<Response>((resolve) => { respond = resolve; })));
    const oldRequest = request("/auth/me", z.unknown(), { envelope: true });
    await waitFor(() => expect(respond).toBeTypeOf("function"));
    replayStudent();
    await signIn({ email: sample.login.body.identifier, password: sample.login.body.password });
    const rejected = expect(oldRequest).rejects.toMatchObject({ detail: { kind: "unauthorized" } });
    respond(wireResponse(authProvider.failures.find((entry) => entry.name === "invalid-me")!));
    await rejected;
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    expect(useAuthStore.getState().user?.id).toBe(identity.userId);
  });
});
