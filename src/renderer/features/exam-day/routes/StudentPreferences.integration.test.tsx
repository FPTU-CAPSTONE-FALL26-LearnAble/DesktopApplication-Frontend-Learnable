import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { authProvider, wireResponse } from "@/api/authProviderFixtures";
import { preferencesProvider, preferencesResponse, preferencesWire } from "@/api/preferencesProviderFixtures";
import { a11ySettingsStore, applyA11ySettings, startReadAloud } from "@/features/a11y-profile";
import { initializeAuth, useAuthStore } from "@/features/auth";
import { SignInRoute } from "./SignInRoute";
import { ConfirmExamRoute } from "./ConfirmExamRoute";
import { testDay } from "@/strings";
import { initialContext, initialState } from "../machine/types";
import { testDayStore } from "../store/testDayStore";
import type { RenewalOutcome, SignInPair } from "@shared/contracts/auth";

const controller = vi.hoisted(() => ({ signedIn: vi.fn(), retryLoad: vi.fn(), refreshSchedules: vi.fn() }));
vi.mock("../runtime", () => ({ testDayController: controller, signOutAll: vi.fn() }));

const sample = authProvider.cases.find((entry) => entry.name === "Student-code")!;
let savedToken: string | null;
const bridge = {
  readToken: vi.fn(async () => savedToken),
  writeToken: vi.fn(async (pair: SignInPair) => { savedToken = pair.accessToken; }),
  renewToken: vi.fn(async (): Promise<RenewalOutcome> => ({ kind: "refused" })),
  clearToken: vi.fn(async () => { savedToken = null; }),
};
const speak = vi.fn();
let stop: (() => void)[] = [];
const root = document.documentElement;

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(authProvider.capturedAt);
  savedToken = null;
  localStorage.clear();
  vi.stubGlobal("learnable", bridge);
  vi.stubGlobal("speechSynthesis", { speak, cancel: vi.fn() });
  vi.stubGlobal("SpeechSynthesisUtterance", class { lang = ""; rate = 1; constructor(public text: string) {} });
  a11ySettingsStore.getState().set({ textScale: 100, readAloud: false, theme: "default", speechRate: 1, zoom: 100 });
  useAuthStore.setState({ user: null, passwordChangeRequired: false, signInEnded: false });
  testDayStore.setState({ state: initialState });
  stop = [applyA11ySettings(), startReadAloud()];
});
afterEach(() => {
  for (const end of stop) end();
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** Replays a student's sign-in, then the given preferences read; any further request fails the test. */
function replay(preferences: Response | Error) {
  const fetcher = vi.fn()
    .mockResolvedValueOnce(wireResponse(sample.login))
    .mockResolvedValueOnce(wireResponse(sample.me));
  if (preferences instanceof Error) fetcher.mockRejectedValueOnce(preferences);
  else fetcher.mockResolvedValueOnce(preferences);
  fetcher.mockImplementation(async (url: string) => { throw new Error(`Unexpected request ${url}`); });
  vi.stubGlobal("fetch", fetcher);
  return fetcher;
}
async function signIn() {
  render(<QueryClientProvider client={new QueryClient()}><MemoryRouter><SignInRoute /></MemoryRouter></QueryClientProvider>);
  fireEvent.click(screen.getByRole("button", { name: testDay.faceSignIn.usePassword }));
  fireEvent.change(screen.getByLabelText(testDay.signIn.email), { target: { value: sample.login.body.identifier } });
  fireEvent.change(screen.getByLabelText(testDay.signIn.password), { target: { value: sample.login.body.password } });
  fireEvent.submit(document.getElementById("signin")!);
  await waitFor(() => expect(controller.signedIn).toHaveBeenCalledOnce());
  cleanup();
}
function showNextScreen() {
  testDayStore.setState({ state: { step: "noExam", context: initialContext } });
  render(<MemoryRouter><ConfirmExamRoute /></MemoryRouter>);
}
/** What Read aloud says, and how fast, when the student moves focus. */
function spokenOnFocus() {
  speak.mockClear();
  document.body.insertAdjacentHTML("beforeend", "<button>Next question</button>");
  document.querySelector<HTMLButtonElement>("body > button")!.focus();
  return speak.mock.calls.map(([utterance]) => ({ text: utterance.text, rate: utterance.rate }));
}

describe("the player starts from the student's preferences", () => {
  it("reads the preferences once after sign-in and starts with the student's speech rate, text size, zoom and contrast", async () => {
    const fetcher = replay(preferencesResponse(preferencesWire("preferences")));
    await signIn();
    const read = fetcher.mock.calls[2];
    expect(read[0]).toMatch(/\/studentprofiles\/me\/preferences$/);
    expect(read[1]?.method ?? "GET").toBe("GET");
    expect(read[1]?.headers).toMatchObject({ Authorization: `Bearer ${savedToken}` });
    // 24px text is one and a half times the player's 16px text.
    expect(root.style.getPropertyValue("--text-scale")).toBe("1.5");
    expect(root.style.getPropertyValue("--page-zoom")).toBe("1.5");
    expect(root.classList.contains("dark")).toBe(true);
    expect(root.dataset.contrast).toBe("dark");
    // Audio feedback is off on this profile, so nothing is spoken.
    expect(spokenOnFocus()).toEqual([]);
    showNextScreen();
    expect(screen.queryByText(testDay.common.preferencesDefaults)).toBeNull();
    expect(screen.getByText(testDay.common.preferencesSynced)).toBeInTheDocument();
  });

  it("does not show the synced banner when account preferences match what was already active", async () => {
    const body = JSON.parse(preferencesWire("preferences").response);
    body.data = { ...body.data, fontSize: 16, zoomPercent: 100, speechRate: 1, contrastTheme: "Default", audioFeedbackEnabled: false };
    replay(new Response(JSON.stringify(body), { status: 200 }));
    await signIn();
    showNextScreen();
    expect(screen.queryByText(testDay.common.preferencesSynced)).toBeNull();
    expect(screen.queryByText(testDay.common.preferencesDefaults)).toBeNull();
  });

  it("clamps values beyond what the player supports to the nearest supported value", async () => {
    replay(preferencesResponse(preferencesWire("preferences-beyond-player")));
    await signIn();
    // 48px text (300%) and 300% zoom both stop at the player's largest step, 200%.
    expect(root.style.getPropertyValue("--text-scale")).toBe("2");
    expect(root.style.getPropertyValue("--page-zoom")).toBe("2");
    // High contrast is the yellow-on-black theme, as on the web app.
    expect(root.dataset.contrast).toBe("yellow");
    // Audio feedback turns Read aloud on at the student's speech rate, the fastest the player allows.
    expect(spokenOnFocus()).toEqual([{ text: "Next question. Button", rate: 2 }]);
  });

  it("starts in the standard theme, keeping the other preferences, when the contrast theme is one the desktop does not know", async () => {
    const body = JSON.parse(preferencesWire("preferences").response);
    body.data.contrastTheme = "Sepia";
    replay(new Response(JSON.stringify(body), { status: 200 }));
    await signIn();
    expect(root.classList.contains("dark")).toBe(false);
    expect(root.dataset.contrast).toBeUndefined();
    expect(root.style.getPropertyValue("--text-scale")).toBe("1.5");
    showNextScreen();
    expect(screen.queryByText(testDay.common.preferencesDefaults)).toBeNull();
    expect(screen.getByText(testDay.common.preferencesSynced)).toBeInTheDocument();
  });

  it("keeps the student's changes during the exam on this computer and never writes preferences", async () => {
    const fetcher = replay(preferencesResponse(preferencesWire("preferences")));
    await signIn();
    a11ySettingsStore.getState().set({ textScale: 200, theme: "white" });
    expect(root.style.getPropertyValue("--text-scale")).toBe("2");
    expect(JSON.parse(localStorage.getItem("learnable.a11y")!).state).toMatchObject({ textScale: 200, theme: "white", zoom: 150, speechRate: 1.25 });
    expect(fetcher).toHaveBeenCalledTimes(3);
    for (const [, init] of fetcher.mock.calls.slice(2)) expect(init?.method ?? "GET").toBe("GET");
  });

  it("does not read the preferences again when a saved sign-in is restored, so the player cannot change under the student", async () => {
    savedToken = "restored-access-token";
    a11ySettingsStore.getState().set({ textScale: 125 });
    const fetcher = vi.fn().mockResolvedValueOnce(wireResponse(sample.me))
      .mockImplementation(async (url: string) => { throw new Error(`Unexpected request ${url}`); });
    vi.stubGlobal("fetch", fetcher);
    await initializeAuth();
    expect(useAuthStore.getState().user).not.toBeNull();
    expect(fetcher).toHaveBeenCalledOnce();
    expect(root.style.getPropertyValue("--text-scale")).toBe("1.25");
  });
});

describe("when the preferences cannot be used", () => {
  it.each([
    ["the student has no profile", () => preferencesResponse(preferencesWire("preferences-without-profile"))],
    ["the exam service cannot be reached", () => new TypeError("Failed to fetch")],
    ["the response is not understood", () => new Response(JSON.stringify({ success: true, message: "", data: { speechRate: "fast" }, errors: null }), { status: 200 })],
  ])("when %s, the player uses its built-in defaults, says so, and entry continues", async (_, preferences) => {
    a11ySettingsStore.getState().set({ textScale: 150, theme: "dark", zoom: 125, speechRate: 1.5, readAloud: true });
    replay(preferences());
    await signIn();
    expect(root.style.getPropertyValue("--text-scale")).toBe("");
    expect(root.style.getPropertyValue("--page-zoom")).toBe("");
    expect(root.classList.contains("dark")).toBe(false);
    expect(spokenOnFocus()).toEqual([]);
    showNextScreen();
    expect(screen.getByText(testDay.common.preferencesDefaults)).toBeInTheDocument();
    // The notice is part of what is read when the screen opens.
    expect(screen.getByRole("heading", { level: 1 })).toHaveFocus();
    expect(screen.getByRole("heading", { level: 1 })).toHaveAccessibleDescription(expect.stringContaining(testDay.common.preferencesDefaults));
  });

  it("was recorded against a provider that refuses an expired read with an empty body", () => {
    expect(preferencesProvider.cases.find((entry) => entry.name === "preferences-expired")).toMatchObject({ status: 401, response: "" });
  });
});
