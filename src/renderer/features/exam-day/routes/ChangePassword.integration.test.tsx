import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { passwordProvider, passwordResponse, passwordWire } from "@/api/passwordProviderFixtures";
import { initializeAuth, useAuthStore } from "@/features/auth";
import { SignInRoute } from "./SignInRoute";
import { testDay } from "@/strings";
import { initialState } from "../machine/types";
import { testDayStore } from "../store/testDayStore";
import type { RenewalOutcome, SignInPair } from "@shared/contracts/auth";

const controller = vi.hoisted(() => ({ signedIn: vi.fn(), retryLoad: vi.fn() }));
vi.mock("../runtime", () => ({ testDayController: controller }));

const t = testDay.changePassword;
const login = passwordWire("login-required");
const temporaryToken = (JSON.parse(login.response) as { data: { accessToken: string } }).data.accessToken;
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
  vi.setSystemTime(passwordProvider.capturedAt);
  savedToken = null;
  vi.stubGlobal("learnable", bridge);
  useAuthStore.setState({ user: null, passwordChangeRequired: false, signInEnded: false, passwordChange: null, passwordChangeOutcome: null });
  testDayStore.setState({ state: initialState });
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });

/** Replays recorded wire cases in order and keeps every request the app sent. */
function replay(...names: string[]) {
  const fetcher = vi.fn<(input: string, init?: RequestInit) => Promise<Response>>();
  for (const name of names) fetcher.mockResolvedValueOnce(passwordResponse(passwordWire(name)));
  vi.stubGlobal("fetch", fetcher);
  return fetcher;
}
function show() {
  render(<QueryClientProvider client={new QueryClient()}><MemoryRouter><SignInRoute /></MemoryRouter></QueryClientProvider>);
}
async function signInWithTemporaryPassword() {
  show();
  fireEvent.click(screen.getByRole("button", { name: testDay.faceSignIn.usePassword }));
  fireEvent.change(screen.getByLabelText(testDay.signIn.email), { target: { value: login.body!.identifier } });
  fireEvent.change(screen.getByLabelText(testDay.signIn.password), { target: { value: login.body!.password } });
  fireEvent.submit(document.getElementById("signin")!);
  await screen.findByRole("heading", { level: 1, name: t.title });
}
function fill(current: string, next: string, confirm = next) {
  fireEvent.change(screen.getByLabelText(t.current), { target: { value: current } });
  fireEvent.change(screen.getByLabelText(t.next), { target: { value: next } });
  fireEvent.change(screen.getByLabelText(t.confirm), { target: { value: confirm } });
}
const submitChange = () => fireEvent.submit(document.getElementById("change-password")!);
const changeBody = (name: string) => passwordWire(name).body as { currentPassword: string; newPassword: string };
const errorSummary = () => document.getElementById("change-password-error");

describe("changing a required password", () => {
  it("appears after signing in to an account that must change its password, storing nothing", async () => {
    replay("login-required");
    await signInWithTemporaryPassword();
    expect(screen.getByRole("heading", { level: 1, name: t.title })).toHaveFocus();
    for (const label of [t.current, t.next, t.confirm]) expect(screen.getByLabelText(label)).toHaveAttribute("type", "password");
    expect(bridge.writeToken).not.toHaveBeenCalled();
    expect(controller.signedIn).not.toHaveBeenCalled();
  });

  it("never appears on an ordinary sign-in screen", () => {
    show();
    expect(screen.queryByLabelText(t.current)).toBeNull();
    expect(screen.getByRole("heading", { level: 1, name: testDay.signIn.title })).toBeInTheDocument();
  });

  it("appears when a restored sign-in reports the account must change its password, and leaves the vault empty", async () => {
    savedToken = temporaryToken;
    replay("me-required");
    await initializeAuth();
    expect(savedToken).toBeNull();
    show();
    expect(screen.getByRole("heading", { level: 1, name: t.title })).toBeInTheDocument();
  });

  it("reports a new password that differs from its confirmation before anything is sent", async () => {
    const fetcher = replay("login-required");
    await signInWithTemporaryPassword();
    const { currentPassword, newPassword } = changeBody("change-success");
    fill(currentPassword, newPassword, `${newPassword}-typo`);
    submitChange();
    const confirm = screen.getByLabelText(t.confirm);
    await waitFor(() => expect(confirm).toHaveAttribute("aria-invalid", "true"));
    expect(confirm).toHaveFocus();
    expect(confirm).toHaveAccessibleDescription(new RegExp(t.errMismatch));
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("announces the exam service's rejection as one focused summary, not on any field", async () => {
    const fetcher = replay("login-required", "change-rejected");
    await signInWithTemporaryPassword();
    const { currentPassword, newPassword } = changeBody("change-rejected");
    fill(currentPassword, newPassword);
    submitChange();
    const reason = (JSON.parse(passwordWire("change-rejected").response) as { message: string }).message;
    await waitFor(() => expect(errorSummary()).toHaveFocus());
    expect(errorSummary()).toHaveTextContent(reason);
    expect(errorSummary()).toHaveAccessibleDescription(t.statusAfterError);
    for (const label of [t.current, t.next, t.confirm]) {
      expect(screen.getByLabelText(label)).not.toHaveAttribute("aria-invalid", "true");
      expect(screen.getByLabelText(label)).toHaveValue("");
    }
    // The change was sent with the held sign-in and exactly the fields the exam service accepts.
    const [path, init] = fetcher.mock.calls[1];
    expect(path).toMatch(/\/auth\/change-password$/);
    expect(new Headers(init?.headers).get("Authorization")).toBe(`Bearer ${temporaryToken}`);
    expect(JSON.parse(String(init?.body))).toEqual({ currentPassword, newPassword });
    expect(screen.getByRole("heading", { level: 1, name: t.title })).toBeInTheDocument();
  });

  it.each([
    ["a wrong current password", () => { replay("login-required", "change-rejected-current"); }, t.errCurrent],
    ["a network failure", () => { replay("login-required").mockRejectedValueOnce(new TypeError("offline")); }, t.errNetwork],
  ])("explains %s plainly and stays on the screen", async (_, network, message) => {
    network();
    await signInWithTemporaryPassword();
    const { currentPassword, newPassword } = changeBody("change-rejected-current");
    fill(currentPassword, newPassword);
    submitChange();
    await waitFor(() => expect(errorSummary()).toHaveFocus());
    expect(errorSummary()).toHaveTextContent(message);
    expect(bridge.writeToken).not.toHaveBeenCalled();
  });

  it("returns to sign-in with its own explanation when the held sign-in has expired", async () => {
    replay("login-required", "change-expired");
    await signInWithTemporaryPassword();
    const { currentPassword, newPassword } = changeBody("change-expired");
    fill(currentPassword, newPassword);
    submitChange();
    // Read with the heading as the sign-in screen opens, and shown as the error summary.
    const heading = await screen.findByRole("heading", { level: 1, name: testDay.signIn.title });
    await waitFor(() => expect(heading).toHaveFocus());
    expect(heading).toHaveAccessibleDescription(new RegExp(testDay.signIn.errChangeExpired));
    expect(document.getElementById("signin-server-error")).toHaveTextContent(testDay.signIn.errChangeExpired);
    expect(testDay.signIn.errChangeExpired).not.toBe(testDay.signIn.errSignInEnded);
    expect(useAuthStore.getState().passwordChange).toBeNull();
  });

  it("returns to sign-in with a spoken confirmation after the password is changed", async () => {
    replay("login-required", "change-success");
    await signInWithTemporaryPassword();
    const { currentPassword, newPassword } = changeBody("change-success");
    fill(currentPassword, newPassword);
    submitChange();
    const heading = await screen.findByRole("heading", { level: 1, name: testDay.signIn.title });
    await waitFor(() => expect(heading).toHaveFocus());
    expect(heading).toHaveAccessibleDescription(new RegExp(testDay.signIn.passwordChanged));
    expect(screen.getByText(testDay.signIn.passwordChanged)).toBeInTheDocument();
    expect(document.getElementById("signin-server-error")).toBeNull();
    // The held sign-in is gone and was never saved.
    expect(useAuthStore.getState().passwordChange).toBeNull();
    expect(bridge.writeToken).not.toHaveBeenCalled();
    expect(controller.signedIn).not.toHaveBeenCalled();
  });

  it("can be operated from the keyboard: Tab through the fields, Ctrl+Enter changes the password", async () => {
    const fetcher = replay("login-required", "change-success");
    await signInWithTemporaryPassword();
    const user = userEvent.setup();
    const { currentPassword, newPassword } = changeBody("change-success");
    await user.tab();
    expect(screen.getByLabelText(t.current)).toHaveFocus();
    await user.keyboard(currentPassword);
    await user.tab();
    expect(screen.getByRole("button", { name: `${testDay.signIn.showPassword}: ${t.current}` })).toHaveFocus();
    await user.tab();
    expect(screen.getByLabelText(t.next)).toHaveFocus();
    await user.keyboard(newPassword);
    await user.tab();
    expect(screen.getByRole("button", { name: `${testDay.signIn.showPassword}: ${t.next}` })).toHaveFocus();
    await user.tab();
    expect(screen.getByLabelText(t.confirm)).toHaveFocus();
    await user.keyboard(newPassword);
    await user.keyboard("{Control>}{Enter}{/Control}");
    await screen.findByRole("heading", { level: 1, name: testDay.signIn.title });
    expect(fetcher.mock.calls[1][0]).toMatch(/\/auth\/change-password$/);
    expect(JSON.parse(String(fetcher.mock.calls[1][1]?.body))).toEqual({ currentPassword, newPassword });
  });

  it("lets the student show and hide each password field with a stable toggle name and pressed state", async () => {
    replay("login-required");
    await signInWithTemporaryPassword();
    const user = userEvent.setup();
    const input = screen.getByLabelText(t.next);
    const toggle = screen.getByRole("button", { name: `${testDay.signIn.showPassword}: ${t.next}` });
    expect(input).toHaveAttribute("type", "password");
    expect(toggle).toHaveAttribute("aria-pressed", "false");
    await user.click(toggle);
    expect(input).toHaveAttribute("type", "text");
    expect(toggle).toHaveAttribute("aria-pressed", "true");
    await user.click(toggle);
    expect(input).toHaveAttribute("type", "password");
    expect(toggle).toHaveAttribute("aria-pressed", "false");
  });

  it("discards the held sign-in when the student goes back to sign in, revoking its refresh token", async () => {
    const fetcher = replay("login-required");
    await signInWithTemporaryPassword();
    fireEvent.click(screen.getByRole("button", { name: t.back }));
    await screen.findByRole("heading", { level: 1, name: testDay.signIn.title });
    expect(useAuthStore.getState().passwordChange).toBeNull();
    expect(bridge.writeToken).not.toHaveBeenCalled();
    // The refresh token issued with the temporary sign-in is not left valid on the exam service.
    const issued = (JSON.parse(login.response) as { data: { refreshToken: string } }).data.refreshToken;
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));
    const [path, init] = fetcher.mock.calls[1];
    expect(path).toMatch(/\/auth\/logout$/);
    expect(new Headers(init?.headers).has("Authorization")).toBe(false);
    expect(JSON.parse(String(init?.body))).toEqual({ refreshToken: issued });
  });

  it("discards the held sign-in when the screen is left any other way", async () => {
    replay("login-required");
    await signInWithTemporaryPassword();
    cleanup();
    await waitFor(() => expect(useAuthStore.getState().passwordChange).toBeNull());
  });
});
