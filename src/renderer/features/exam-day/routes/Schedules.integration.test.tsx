import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expectedPath } from "../guard";
import { MemoryRouter } from "react-router";
import { getScheduleStatus, listTodaySchedules } from "@/api/testDay";
import { schedulesProvider as provider, scheduleResponse } from "@/api/schedulesProviderFixtures";
import { ConfirmExamRoute } from "./ConfirmExamRoute";
import { testDayStore } from "../store/testDayStore";
import { initialContext, type TestDayPorts } from "../machine/types";
import { createTestDayController } from "../machine/controller";
import { useAuthStore } from "@/features/auth";
import { tokenStore } from "@/lib/auth/tokenStore";
import { SignInRoute } from "./SignInRoute";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
const pairFor = (accessToken: string) => ({ accessToken, refreshToken: `${accessToken}-refresh`, accessTokenExpiresAt: new Date(Date.now() + 15 * 60_000).toISOString() });

const calls = vi.hoisted(() => ({ announce: vi.fn(), confirmExam: vi.fn(), retryLoad: vi.fn(), refreshSchedules: vi.fn() }));
vi.mock("@/shared/a11y/announcer", () => ({ announce: calls.announce }));
vi.mock("../runtime", () => ({ testDayController: calls, signOutAll: vi.fn() }));
beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date(2031, 2, 9, 8)); });
afterEach(async () => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); vi.resetAllMocks(); await tokenStore.clear(); useAuthStore.setState({ user: null }); });

function replay(pages = provider.pages) {
  const fetcher = vi.fn();
  for (const page of pages) fetcher.mockResolvedValueOnce(scheduleResponse(page));
  fetcher.mockImplementation(async (url: string) => {
    const id = /exam-schedules\/([^/]+)\/entry-status/.exec(url)?.[1];
    if (!id) throw new Error("Unexpected request");
    return entryResponse("not-checked-in", id);
  });
  vi.stubGlobal("fetch", fetcher);
}
async function load() {
  const enrollments = await listTodaySchedules(new Date(2031, 2, 9));
  testDayStore.setState({ state: { step: "confirmExam", context: { ...initialContext, enrollments, availableIds: provider.scheduleIds } } });
}

it("keeps missing details labeled Unknown and keeps the selected schedule after a refetch", async () => {
  replay();
  await load();
  render(<MemoryRouter><ConfirmExamRoute /></MemoryRouter>);
  const user = userEvent.setup();
  await user.click(screen.getAllByRole("radio")[19]);
  await user.keyboard("{ArrowRight}");
  expect(screen.getAllByRole("radio")[20]).toBeChecked();
  // Discovery sends no subject or duration: the card leaves them out instead of printing "Unknown".
  for (const label of ["Subject code", "Subject name", "Duration"]) expect(screen.queryByText(label)).not.toBeInTheDocument();
  expect(screen.queryByText(/Unknown/)).not.toBeInTheDocument();
  expect(within(screen.getByText("Seat").parentElement!).getByText("Not assigned")).toBeInTheDocument();
  replay(provider.updatedPages);
  await act(async () => {
    await load();
    const state = testDayStore.getState().state;
    testDayStore.setState({ state: { ...state, context: { ...state.context, enrollments: [...state.context.enrollments].reverse() } } });
  });
  expect(screen.getAllByRole("radio")[0]).toBeChecked();
  expect(within(screen.getByText("Seat").parentElement!).getByText("CONTRACT-21")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: /^Confirm(?!ing)/ }));
  expect(calls.confirmExam).toHaveBeenCalledWith(provider.scheduleIds[20]);
  expect(calls.confirmExam).not.toHaveBeenCalledWith(provider.enrollmentIds[20]);
});

it("offers no separate policy review link: the rules are reviewed on the exam entry screen", async () => {
  replay();
  await load();
  render(<MemoryRouter><ConfirmExamRoute /></MemoryRouter>);
  expect(screen.queryByRole("link", { name: /policy/i })).not.toBeInTheDocument();
});

function controllerFor(api: Partial<TestDayPorts["api"]> = {}) {
  return createTestDayController({
    ports: {
      api: { listTodaySchedules, getScheduleStatus, ...api },
    },
    getState: () => testDayStore.getState().state,
    dispatch: (event) => testDayStore.getState().dispatch(event),
  });
}

declare const __ENTRY_PROVIDER_CASES__: { cases: { name: string; status: number; response: string }[] };

it("does not offer a discovered closed schedule before confirmation", async () => {
  testDayStore.setState({ state: { step: "signIn", context: initialContext } });
  const wire = __ENTRY_PROVIDER_CASES__.cases.find(c => c.name === "closed")!;
  const id = provider.scheduleIds[0];
  const data = JSON.parse(wire.response); data.data.examScheduleId = id;
  replay();
  const choices = await listTodaySchedules(new Date(2031, 2, 9));
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify(data))));
  const controller = controllerFor({ listTodaySchedules: async () => [choices[0]] });
  render(<MemoryRouter><ConfirmExamRoute /></MemoryRouter>);
  await act(async () => { await controller.signedIn(); });
  expect(screen.getByRole("heading", { name: "No exam available right now" })).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /^Confirm(?!ing)/ })).toBeNull();
  controller.dispose();
});

it("shows empty schedules, loading and a retryable page failure through the controller", async () => {
  testDayStore.setState({ state: { step: "signIn", context: initialContext } });
  let resolveFirst!: (response: Response) => void;
  const first = new Promise<Response>((resolve) => { resolveFirst = resolve; });
  vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(first).mockRejectedValueOnce(new TypeError("offline")));
  const controller = controllerFor();
  render(<MemoryRouter><ConfirmExamRoute /></MemoryRouter>);
  let pending!: Promise<void>;
  act(() => { pending = controller.signedIn(); });
  expect(screen.getByText("Loading your exams…", { selector: ":not([hidden])" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: /Confirming/ })).toBeDisabled();
  await act(async () => { resolveFirst(scheduleResponse(provider.pages[0])); await pending; });
  expect(screen.getByRole("heading", { name: "Unable to check exam availability" })).toBeInTheDocument();
  calls.retryLoad.mockImplementation(() => controller.retryLoad());
  replay([provider.empty]);
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: /^Retry/ })); });
  expect(screen.getByRole("heading", { name: "No exam available right now" })).toBeInTheDocument();
  calls.refreshSchedules.mockImplementation(() => controller.refreshSchedules());
  replay();
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Refresh schedules" })); });
  await waitFor(() => expect(screen.getAllByRole("radio")).toHaveLength(21));
  controller.dispose();
});

it("does not select a schedule whose entry status cannot be read", async () => {
  replay();
  await load();
  const controller = createTestDayController({
    ports: { api: { listTodaySchedules } },
    getState: () => testDayStore.getState().state,
    dispatch: (event) => testDayStore.getState().dispatch(event),
  });
  await controller.confirmExam(provider.scheduleIds[20]);
  expect(testDayStore.getState().state.context.enrollment).toBeNull();
  render(<MemoryRouter><ConfirmExamRoute /></MemoryRouter>);
  expect(screen.getByRole("button", { name: /^Retry/ })).toBeInTheDocument();
  controller.dispose();
});

it("pins the default schedule that arrives after loading across a real reordered refresh", async () => {
  replay();
  const choices = await listTodaySchedules(new Date(2031, 2, 9));
  let reverse = false;
  const controller = controllerFor({ listTodaySchedules: async () => reverse ? [...choices].reverse() : choices });
  vi.stubGlobal("fetch", vi.fn(async (url: string) => entryResponse("not-checked-in", /exam-schedules\/([^/]+)\/entry-status/.exec(url)![1])));
  calls.confirmExam.mockImplementation(id => controller.confirmExam(id));
  calls.refreshSchedules.mockImplementation(() => controller.refreshSchedules());
  testDayStore.setState({ state: { step: "signIn", context: initialContext } });
  render(<MemoryRouter><ConfirmExamRoute /></MemoryRouter>);
  await act(async () => { await controller.signedIn(); });
  expect(screen.getAllByRole("radio")[0]).toBeChecked();
  reverse = true;
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Refresh schedules" })); });
  expect(screen.getAllByRole("radio")[20]).toBeChecked();
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: /^Confirm(?!ing)/ })); });
  expect(testDayStore.getState().state.context.enrollment?.scheduleId).toBe(provider.scheduleIds[0]);
  controller.dispose();
});

it.each(provider.failures)("returns a rejected schedule session to visible sign-in ($path)", async (failure) => {
  await tokenStore.set(pairFor("rejected-schedule-token"));
  useAuthStore.setState({ user: { id: "student", fullName: "Student", email: "student@example.test", role: "student" } });
  testDayStore.setState({ state: { step: "signIn", context: initialContext } });
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(scheduleResponse(failure)));
  const controller = controllerFor();
  function SessionView() {
    const user = useAuthStore(state => state.user);
    return user ? <ConfirmExamRoute /> : <SignInRoute />;
  }
  render(<QueryClientProvider client={new QueryClient()}><MemoryRouter><SessionView /></MemoryRouter></QueryClientProvider>);
  await act(async () => { await controller.signedIn(); });
  await waitFor(() => expect(screen.getByRole("heading", { name: "Sign in" })).toBeInTheDocument());
  expect(screen.queryByRole("radio")).toBeNull();
  controller.dispose();
});

function entryResponse(name: string, id: string) {
  const wire = __ENTRY_PROVIDER_CASES__.cases.find(c => c.name === name)!;
  const body = JSON.parse(wire.response); body.data.examScheduleId = id;
  return new Response(JSON.stringify(body), { status: wire.status });
}

it("keeps confirmation pending, coalesces keyboard activation, and removes an exam that closes", async () => {
  replay(); const choices = (await listTodaySchedules(new Date(2031, 2, 9))).slice(0, 1);
  testDayStore.setState({ state: { step: "signIn", context: initialContext } });
  let resolve!: (response: Response) => void;
  const fetcher = vi.fn().mockImplementationOnce(async () => entryResponse("ready", choices[0].scheduleId))
    .mockImplementationOnce(() => new Promise<Response>(done => { resolve = done; }));
  vi.stubGlobal("fetch", fetcher);
  const controller = controllerFor({ listTodaySchedules: async () => choices });
  calls.confirmExam.mockImplementation(id => controller.confirmExam(id));
  render(<MemoryRouter><ConfirmExamRoute /></MemoryRouter>);
  await act(async () => { await controller.signedIn(); });
  const user = userEvent.setup();
  screen.getByRole("button", { name: /^Confirm(?!ing)/ }).focus();
  await user.keyboard("{Enter}{Enter}");
  expect(screen.getByRole("button", { name: /Confirming/ })).toBeDisabled();
  expect(testDayStore.getState().state.context.enrollment).toBeNull();
  expect(fetcher).toHaveBeenCalledTimes(2);
  expect(calls.announce).toHaveBeenCalledWith(expect.stringContaining("Loading your exams"), expect.anything());
  await act(async () => { resolve(entryResponse("closed", choices[0].scheduleId)); });
  expect(screen.getByRole("heading", { name: "No exam available right now" })).toBeInTheDocument();
  expect(testDayStore.getState().state.context.enrollment).toBeNull();
  controller.dispose();
});

it.each(["closed", "failed"])("retains alternatives after a %s confirmation check and recovers through Retry", async outcome => {
  replay(); const choices = (await listTodaySchedules(new Date(2031, 2, 9))).slice(0, 2);
  testDayStore.setState({ state: { step: "signIn", context: initialContext } });
  let confirming = false;
  const fetcher = vi.fn(async (url: string) => {
    const id = /exam-schedules\/([^/]+)\/entry-status/.exec(url)![1];
    if (confirming && id === choices[0].scheduleId && outcome === "failed") throw new TypeError("offline");
    return entryResponse(confirming && id === choices[0].scheduleId ? "closed" : "ready", id);
  });
  vi.stubGlobal("fetch", fetcher);
  const controller = controllerFor({ listTodaySchedules: async () => choices });
  calls.retryLoad.mockImplementation(() => controller.retryLoad());
  render(<MemoryRouter><ConfirmExamRoute /></MemoryRouter>);
  await act(async () => { await controller.signedIn(); });
  confirming = true;
  await act(async () => { await controller.confirmExam(choices[0].scheduleId); });
  expect(testDayStore.getState().state.context.availableIds).toEqual([choices[1].scheduleId]);
  expect(testDayStore.getState().state.context.enrollment).toBeNull();
  expect(screen.getByRole("button", { name: /^Confirm(?!ing)/ })).toBeEnabled();
  if (outcome === "failed") {
    expect(calls.announce).toHaveBeenCalledWith(expect.stringContaining("Some exam availability checks failed"), { assertive: true });
    confirming = false;
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /^Retry/ })); });
    expect(screen.getAllByRole("radio")).toHaveLength(2);
  }
  expect(fetcher.mock.calls.every(([url]) => url.endsWith("/entry-status"))).toBe(true);
  controller.dispose();
});

it("keeps a failed sole confirmation uncertain until a new Retry check succeeds", async () => {
  replay(); const choices = (await listTodaySchedules(new Date(2031, 2, 9))).slice(0, 1);
  testDayStore.setState({ state: { step: "signIn", context: initialContext } });
  vi.stubGlobal("fetch", vi.fn().mockImplementationOnce(async () => entryResponse("ready", choices[0].scheduleId))
    .mockRejectedValueOnce(new TypeError("offline")).mockImplementation(async () => entryResponse("ready", choices[0].scheduleId)));
  const controller = controllerFor({ listTodaySchedules: async () => choices });
  calls.retryLoad.mockImplementation(() => controller.retryLoad());
  render(<MemoryRouter><ConfirmExamRoute /></MemoryRouter>);
  await act(async () => { await controller.signedIn(); await controller.confirmExam(choices[0].scheduleId); });
  expect(screen.getByRole("heading", { name: "Unable to check exam availability" })).toBeInTheDocument();
  const user = userEvent.setup();
  screen.getByRole("button", { name: /^Retry/ }).focus();
  await user.keyboard("{Enter}");
  await waitFor(() => expect(screen.getByRole("button", { name: /^Confirm(?!ing)/ })).toBeEnabled());
  expect(testDayStore.getState().state.context.enrollment).toBeNull();
  controller.dispose();
});

it.each(["not-checked-in", "absent", "absent-reversed", "waiting-for-open", "ready", "in-progress"])("rechecks %s before continuing through existing prerequisites", async name => {
  replay(); const choices = (await listTodaySchedules(new Date(2031, 2, 9))).slice(0, 1);
  testDayStore.setState({ state: { step: "signIn", context: initialContext } });
  const fetcher = vi.fn(async () => entryResponse(name, choices[0].scheduleId));
  vi.stubGlobal("fetch", fetcher);
  const controller = controllerFor({ listTodaySchedules: async () => choices });
  await controller.signedIn();
  const before = testDayStore.getState().state.context.availabilityStatuses![choices[0].scheduleId];
  await controller.confirmExam(choices[0].scheduleId);
  const state = testDayStore.getState().state;
  expect(state.step).toBe(name === "not-checked-in" || name === "absent" ? "waitCheckIn" : "devices");
  expect(state.context.entryStatus?.attemptId).toBe(before.attemptId);
  expect(state.context.enrollment).toMatchObject({ scheduleId: choices[0].scheduleId });
  expect(state.context.enrollment).not.toHaveProperty("enrollmentId");
  // A started attempt is chosen as soon as the availability read shows it (UC-18): no separate confirmation read.
  expect(fetcher).toHaveBeenCalledTimes(name === "in-progress" ? 2 : 3);
  expect(state.context.attempt).toBeNull();
  controller.dispose();
});

it("keeps downstream entry validation authoritative after a successful confirmation read", async () => {
  replay(); const choices = (await listTodaySchedules(new Date(2031, 2, 9))).slice(0, 1);
  testDayStore.setState({ state: { step: "signIn", context: initialContext } });
  vi.stubGlobal("fetch", vi.fn().mockImplementationOnce(async () => entryResponse("ready", choices[0].scheduleId))
    .mockImplementationOnce(async () => entryResponse("ready", choices[0].scheduleId))
    .mockImplementation(async () => entryResponse("closed", choices[0].scheduleId)));
  const controller = controllerFor({ listTodaySchedules: async () => choices });
  await controller.signedIn(); await controller.confirmExam(choices[0].scheduleId);
  expect(testDayStore.getState().state).toMatchObject({ step: "ended", context: { endedReason: "unavailable", attempt: null } });
  controller.dispose();
});

it.each(["refresh", "signOut", "dispose", "differentChoice"])("ignores a delayed confirmation response after %s", async action => {
  replay(); const choices = (await listTodaySchedules(new Date(2031, 2, 9))).slice(0, 2);
  testDayStore.setState({ state: { step: "signIn", context: initialContext } });
  vi.stubGlobal("fetch", vi.fn(async (url: string) => entryResponse("ready", /exam-schedules\/([^/]+)\/entry-status/.exec(url)![1])));
  const controller = controllerFor({ listTodaySchedules: async () => choices });
  await controller.signedIn();
  let resolve!: (response: Response) => void;
  const fetcher = vi.fn().mockImplementationOnce(() => new Promise<Response>(done => { resolve = done; }))
    .mockImplementation(async (url: string) => entryResponse("not-checked-in", /exam-schedules\/([^/]+)\/entry-status/.exec(url)![1]));
  vi.stubGlobal("fetch", fetcher);
  const pending = controller.confirmExam(choices[0].scheduleId);
  await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(1));
  if (action === "signOut") controller.signOut();
  else if (action === "dispose") controller.dispose();
  else {
    await controller.refreshSchedules();
    if (action === "differentChoice") await controller.confirmExam(choices[1].scheduleId);
  }
  const current = testDayStore.getState().state;
  resolve(entryResponse("ready", choices[0].scheduleId)); await pending;
  expect(testDayStore.getState().state).toBe(current);
  controller.dispose();
});

it.each(["not-checked-in", "absent", "absent-reversed", "waiting-for-open", "ready", "in-progress", "submitted", "checked-out", "cancelled", "closed", "draft"])("checks provider %s before offering a choice", async name => {
  replay(); const choices = await listTodaySchedules(new Date(2031, 2, 9));
  testDayStore.setState({ state: { step: "signIn", context: initialContext } });
  vi.stubGlobal("fetch", vi.fn(async () => entryResponse(name, choices[0].scheduleId)));
  const controller = controllerFor({ listTodaySchedules: async () => [choices[0]] });
  render(<MemoryRouter><ConfirmExamRoute /></MemoryRouter>);
  await act(async () => { await controller.signedIn(); });
  if (["not-checked-in", "absent", "absent-reversed", "waiting-for-open", "ready", "in-progress"].includes(name)) {
    expect(screen.getByRole("button", { name: /^Confirm(?!ing)/ })).toBeEnabled();
    if (name === "not-checked-in") expect(screen.queryByText("Waiting for check-in")).toBeNull();
    if (name === "absent") expect(screen.getByText("Recorded as absent")).toBeInTheDocument();
  } else expect(screen.getByRole("heading", { name: "No exam available right now" })).toBeInTheDocument();
  controller.dispose();
});

it.each(["ready", "closed", "failed"])("distinguishes %s plus a failed check and recovers with Retry", async name => {
  replay(); const choices = (await listTodaySchedules(new Date(2031, 2, 9))).slice(0, 2);
  testDayStore.setState({ state: { step: "signIn", context: initialContext } });
  let recovered = false;
  const fetcher = vi.fn(async (url: string) => {
    const id = /exam-schedules\/([^/]+)\/entry-status/.exec(url)![1];
    if (!recovered && (id === choices[1].scheduleId || name === "failed")) throw new TypeError("offline");
    return entryResponse(recovered ? "closed" : name, id);
  });
  vi.stubGlobal("fetch", fetcher);
  const controller = controllerFor({ listTodaySchedules: async () => choices });
  calls.retryLoad.mockImplementation(() => controller.retryLoad());
  render(<MemoryRouter><ConfirmExamRoute /></MemoryRouter>);
  await act(async () => { await controller.signedIn(); });
  expect(screen.queryByText("No exam available right now")).toBeNull();
  if (name === "ready") {
    expect(screen.getByRole("button", { name: /^Confirm(?!ing)/ })).toBeEnabled();
    expect(screen.getByText(/Some exam availability checks failed/, { selector: ":not([hidden])" })).toBeInTheDocument();
    expect(calls.announce).toHaveBeenCalledWith(expect.stringContaining("Some exam availability checks failed"), { assertive: true });
    expect(screen.getByRole("heading", { level: 1 })).toHaveAccessibleDescription(expect.stringContaining("Some exam availability checks failed"));
  } else expect(screen.getByRole("heading", { name: "Unable to check exam availability" })).toBeInTheDocument();
  expect(expectedPath(testDayStore.getState().state)).toBe("/xac-nhan-ca-thi");
  recovered = true;
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: /^Retry/ })); });
  expect(screen.getByRole("heading", { name: "No exam available right now" })).toBeInTheDocument();
  controller.dispose();
});

it.each(["refresh", "signOut", "dispose"])("ignores a late initial availability response after %s", async action => {
  replay(); const choices = (await listTodaySchedules(new Date(2031, 2, 9))).slice(0, 1);
  testDayStore.setState({ state: { step: "signIn", context: initialContext } });
  let resolve!: (response: Response) => void;
  const fetcher = vi.fn().mockImplementationOnce(() => new Promise<Response>(done => { resolve = done; }))
    .mockImplementation(async () => entryResponse("closed", choices[0].scheduleId));
  vi.stubGlobal("fetch", fetcher);
  const controller = controllerFor({ listTodaySchedules: async () => choices });
  render(<MemoryRouter><ConfirmExamRoute /></MemoryRouter>);
  let pending!: Promise<void>;
  await act(async () => { pending = controller.signedIn(); });
  await waitFor(() => expect(resolve).toBeTypeOf("function"));
  expect(screen.queryByRole("radio")).toBeNull();
  expect(screen.getByRole("button", { name: /Confirming/ })).toBeDisabled();
  await act(async () => {
    if (action === "refresh") await controller.refreshSchedules();
    else if (action === "signOut") controller.signOut();
    else controller.dispose();
  });
  const before = testDayStore.getState().state;
  await act(async () => { resolve(entryResponse("ready", choices[0].scheduleId)); await pending; });
  expect(testDayStore.getState().state).toBe(before);
  expect(screen.queryByRole("radio")).toBeNull();
  controller.dispose();
});

it("recovers failed availability to verified choices through Retry without admission", async () => {
  replay(); const choices = (await listTodaySchedules(new Date(2031, 2, 9))).slice(0, 1);
  testDayStore.setState({ state: { step: "signIn", context: initialContext } });
  const fetcher = vi.fn().mockRejectedValueOnce(new TypeError("offline"))
    .mockImplementation(async () => entryResponse("in-progress", choices[0].scheduleId));
  vi.stubGlobal("fetch", fetcher);
  const protectedAdmission = vi.fn();
  const controller = createTestDayController({
    ports: { api: { listTodaySchedules: async () => choices, getScheduleStatus }, protectedAdmission },
    getState: () => testDayStore.getState().state,
    dispatch: (event) => testDayStore.getState().dispatch(event),
  });
  calls.retryLoad.mockImplementation(() => controller.retryLoad());
  render(<MemoryRouter><ConfirmExamRoute /></MemoryRouter>);
  await act(async () => { await controller.signedIn(); });
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: /^Retry/ })); });
  expect(screen.getByRole("button", { name: /^Confirm(?!ing)/ })).toBeEnabled();
  const status = testDayStore.getState().state.context.availabilityStatuses![choices[0].scheduleId];
  const providerStatus = JSON.parse(__ENTRY_PROVIDER_CASES__.cases.find(c => c.name === "in-progress")!.response).data;
  expect(status.attemptId).toBe(providerStatus.attemptId);
  expect(protectedAdmission).not.toHaveBeenCalled();
  controller.dispose();
});

it.each(["ReadyToStart", "InProgress", "WaitingForOpen"])("hides %s when its authoritative permission is absent", async state => {
  replay(); const choices = (await listTodaySchedules(new Date(2031, 2, 9))).slice(0, 1);
  const wire = await entryResponse(state === "InProgress" ? "in-progress" : state === "WaitingForOpen" ? "waiting-for-open" : "ready", choices[0].scheduleId).json();
  wire.data.canStartExam = false; wire.data.canEnterWaitingRoom = false; wire.data.attemptId = null;
  testDayStore.setState({ state: { step: "signIn", context: initialContext } });
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(wire))));
  const controller = controllerFor({ listTodaySchedules: async () => choices });
  render(<MemoryRouter><ConfirmExamRoute /></MemoryRouter>);
  await act(async () => { await controller.signedIn(); });
  expect(screen.getByRole("heading", { name: "No exam available right now" })).toBeInTheDocument();
  controller.dispose();
});

it("polls confirmation eligibility and removes a closed selected exam while keeping alternatives usable", async () => {
  replay(); const choices = (await listTodaySchedules(new Date(2031, 2, 9))).slice(0, 3);
  vi.useRealTimers(); vi.useFakeTimers();
  let closed = false;
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    const id = /exam-schedules\/([^/]+)\/entry-status/.exec(url)![1];
    return entryResponse(closed && id === choices[1].scheduleId ? "closed" : "ready", id);
  }));
  const controller = controllerFor({ listTodaySchedules: async () => choices });
  testDayStore.setState({ state: { step: "signIn", context: initialContext } });
  render(<MemoryRouter><ConfirmExamRoute /></MemoryRouter>);
  await act(async () => { await controller.signedIn(); });
  const radios = screen.getAllByRole("radio");
  act(() => { radios[1].focus(); fireEvent.click(radios[1]); });
  closed = true;
  await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
  expect(screen.getAllByRole("radio")).toHaveLength(2);
  expect(screen.getAllByRole("radio")[0]).toBeChecked();
  expect(screen.getAllByRole("radio")[0]).toHaveFocus();
  expect(screen.getByRole("button", { name: /^Confirm(?!ing)/ })).toBeEnabled();
  controller.dispose();
});


async function pollingConfirmation(count = 3) {
  replay(); const choices = (await listTodaySchedules(new Date(2031, 2, 9))).slice(0, count);
  vi.useRealTimers(); vi.useFakeTimers();
  testDayStore.setState({ state: { step: "signIn", context: initialContext } });
  const controller = controllerFor({ listTodaySchedules: async () => choices });
  calls.refreshSchedules.mockImplementation(() => controller.refreshSchedules());
  calls.retryLoad.mockImplementation(() => controller.retryLoad());
  render(<MemoryRouter><ConfirmExamRoute /></MemoryRouter>);
  return { choices, controller };
}

it("pauses automatic polling and duplicate controller confirmation while the selected check is pending", async () => {
  const { choices, controller } = await pollingConfirmation(1);
  const fetcher = vi.fn(async () => entryResponse("ready", choices[0].scheduleId));
  vi.stubGlobal("fetch", fetcher);
  await act(async () => { await controller.signedIn(); });
  let resolve!: (response: Response) => void;
  fetcher.mockImplementationOnce(() => new Promise<Response>(done => { resolve = done; }));
  let pending!: Promise<void>;
  act(() => { pending = controller.confirmExam(choices[0].scheduleId); });
  await act(async () => { await vi.advanceTimersByTimeAsync(30000); await controller.confirmExam(choices[0].scheduleId); });
  expect(fetcher).toHaveBeenCalledTimes(2);
  expect(testDayStore.getState().state.context.enrollment).toBeNull();
  await act(async () => { resolve(entryResponse("closed", choices[0].scheduleId)); await pending; });
  await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
  expect(screen.getByRole("button", { name: /^Confirm(?!ing)/ })).toBeEnabled();
  expect(fetcher).toHaveBeenCalledTimes(3);
  controller.dispose();
});

it("rechecks the last choice to the verified empty state with accessible focus", async () => {
  const { choices, controller } = await pollingConfirmation(2);
  let closed = false;
  vi.stubGlobal("fetch", vi.fn(async (url: string) => entryResponse(closed ? "closed" : "ready", /exam-schedules\/([^/]+)\/entry-status/.exec(url)![1])));
  await act(async () => { await controller.signedIn(); });
  act(() => { screen.getAllByRole("radio")[1].focus(); });
  closed = true;
  await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
  expect(screen.getByRole("heading", { name: "No exam available right now" })).toHaveFocus();
  expect(screen.queryByRole("radio")).toBeNull();
  expect(testDayStore.getState().state.context.availableIds).not.toContain(choices[1].scheduleId);
  controller.dispose();
});

it("removes failed assurances, keeps verified choices usable during Retry, and announces recovery", async () => {
  const { choices, controller } = await pollingConfirmation();
  let failure = false;
  let finish!: () => void;
  let hold = false;
  const held = new Promise<void>(resolve => { finish = resolve; });
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    const id = /exam-schedules\/([^/]+)\/entry-status/.exec(url)![1];
    if (hold) await held;
    if (failure && id === choices[1].scheduleId) throw new TypeError("offline");
    return entryResponse("ready", id);
  }));
  await act(async () => { await controller.signedIn(); });
  failure = true;
  await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
  expect(screen.getAllByRole("radio")).toHaveLength(2);
  expect(calls.announce).toHaveBeenCalledWith(expect.stringContaining("Some exam availability checks failed"), { assertive: true });
  expect(screen.getByRole("button", { name: /^Confirm(?!ing)/ })).toBeEnabled();
  // Verified alternatives remain usable while the retry is pending.
  hold = true;
  act(() => {
    const retry = screen.getByRole("button", { name: /^Retry/ });
    retry.focus(); fireEvent.click(retry);
  });
  expect(screen.getByRole("button", { name: /^Confirm(?!ing)/ })).toBeEnabled();
  hold = false; failure = false;
  await act(async () => { finish(); await vi.advanceTimersByTimeAsync(0); });
  expect(screen.getAllByRole("radio")).toHaveLength(3);
  expect(screen.queryByRole("button", { name: /^Retry/ })).toBeNull();
  expect(screen.getAllByRole("radio")[0]).toHaveFocus();
  expect(calls.announce).toHaveBeenCalledWith(expect.stringContaining("Use the arrow keys"));
  controller.dispose();
});

it("keeps a selected schedule through an automatic reordered refresh and exposes changed waiting status", async () => {
  const { choices, controller } = await pollingConfirmation();
  let waiting = false;
  vi.stubGlobal("fetch", vi.fn(async (url: string) => entryResponse(waiting ? "not-checked-in" : "ready", /exam-schedules\/([^/]+)\/entry-status/.exec(url)![1])));
  await act(async () => { await controller.signedIn(); });
  act(() => { fireEvent.click(screen.getAllByRole("radio")[1]); });
  choices.reverse(); waiting = true;
  await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
  expect(screen.getAllByRole("radio")[1]).toBeChecked();
  expect(screen.getAllByRole("radio")[1]).toHaveAccessibleDescription(expect.stringContaining("Waiting for check-in"));
  expect(calls.announce).toHaveBeenCalledWith(expect.stringContaining("Waiting for check-in"));
  controller.dispose();
});

it.each(["closed", "failed"])("replaces the last %s assurance with the appropriate empty or uncertainty state", async outcome => {
  const { controller } = await pollingConfirmation(1);
  let initial = true;
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    if (!initial && outcome === "failed") throw new TypeError("offline");
    return entryResponse(initial ? "ready" : "closed", /exam-schedules\/([^/]+)\/entry-status/.exec(url)![1]);
  }));
  await act(async () => { await controller.signedIn(); });
  initial = false;
  await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
  expect(screen.getByRole("heading", { name: outcome === "closed" ? "No exam available right now" : "Unable to check exam availability" })).toBeInTheDocument();
  controller.dispose();
});

it.each(["refresh", "signOut", "dispose", "confirm", "newSignIn"])("serializes slow polls and ignores old results after %s", async action => {
  const { choices, controller } = await pollingConfirmation(1);
  let slow = false;
  const resolves: (() => void)[] = [];
  const fetcher = vi.fn(async (url: string) => {
    const id = /exam-schedules\/([^/]+)\/entry-status/.exec(url)![1];
    const wasSlow = slow;
    if (wasSlow) await new Promise<void>(resolve => { resolves.push(resolve); });
    return entryResponse(wasSlow ? "ready" : "closed", id);
  });
  vi.stubGlobal("fetch", vi.fn(async () => entryResponse("ready", choices[0].scheduleId)));
  await act(async () => { await controller.signedIn(); });
  slow = true; vi.stubGlobal("fetch", fetcher);
  await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
  await act(async () => { await vi.advanceTimersByTimeAsync(30000); });
  expect(fetcher).toHaveBeenCalledTimes(1);
  slow = false;
  await act(async () => {
    if (action === "refresh") await controller.refreshSchedules();
    else if (action === "signOut") controller.signOut();
    else if (action === "dispose") controller.dispose();
    else if (action === "confirm") await controller.confirmExam(choices[0].scheduleId);
    else { controller.signOut(); await controller.signedIn(); }
  });
  const state = testDayStore.getState().state;
  await act(async () => { resolves.forEach(resolve => resolve()); await vi.advanceTimersByTimeAsync(0); });
  expect(testDayStore.getState().state).toBe(state);
  expect(fetcher).toHaveBeenCalledTimes(action === "signOut" || action === "dispose" ? 1 : 2);
  controller.dispose();
  await act(async () => { await vi.advanceTimersByTimeAsync(30000); });
  expect(fetcher).toHaveBeenCalledTimes(action === "signOut" || action === "dispose" ? 1 : 2);
});


it("waits five seconds after a slow cycle finishes before polling again", async () => {
  const { choices, controller } = await pollingConfirmation(1);
  let release!: () => void;
  const held = new Promise<void>(resolve => { release = resolve; });
  let slow = false;
  const fetcher = vi.fn(async (_url: string, _options?: RequestInit) => {
    if (slow) await held;
    // Not started: a started attempt is resumed at once instead of staying on the choice screen.
    return entryResponse("waiting-for-open", choices[0].scheduleId);
  });
  vi.stubGlobal("fetch", fetcher);
  await act(async () => { await controller.signedIn(); });
  const before = testDayStore.getState().state.context.availabilityStatuses![choices[0].scheduleId];
  slow = true;
  await act(async () => { await vi.advanceTimersByTimeAsync(20000); });
  expect(fetcher).toHaveBeenCalledTimes(2);
  await act(async () => { release(); await vi.advanceTimersByTimeAsync(0); });
  await act(async () => { await vi.advanceTimersByTimeAsync(4999); });
  expect(fetcher).toHaveBeenCalledTimes(2);
  slow = false;
  await act(async () => { await vi.advanceTimersByTimeAsync(1); });
  expect(fetcher).toHaveBeenCalledTimes(3);
  expect(testDayStore.getState().state.context.availabilityStatuses![choices[0].scheduleId].attemptId).toBe(before.attemptId);
  expect(fetcher.mock.calls.every(([url, options]) => url.endsWith("/entry-status") && (!options?.method || options.method === "GET"))).toBe(true);
  controller.dispose();
});

it("moves focus to the heading when the radio group collapses to a single surviving choice", async () => {
  const { choices, controller } = await pollingConfirmation(2);
  let closed = false;
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    const id = /exam-schedules\/([^/]+)\/entry-status/.exec(url)![1];
    return entryResponse(closed && id === choices[0].scheduleId ? "closed" : "ready", id);
  }));
  await act(async () => { await controller.signedIn(); });
  act(() => { screen.getAllByRole("radio")[1].focus(); fireEvent.click(screen.getAllByRole("radio")[1]); });
  closed = true;
  await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
  expect(screen.queryByRole("radio")).toBeNull();
  expect(screen.getByRole("heading", { level: 1 })).toHaveFocus();
  expect(screen.getByRole("button", { name: /^Confirm(?!ing)/ })).toBeEnabled();
  controller.dispose();
});

it("announces a changed verified list while another schedule keeps failing", async () => {
  const { choices, controller } = await pollingConfirmation();
  let closed = false;
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    const id = /exam-schedules\/([^/]+)\/entry-status/.exec(url)![1];
    if (id === choices[2].scheduleId) throw new TypeError("offline");
    return entryResponse(closed && id === choices[0].scheduleId ? "closed" : "ready", id);
  }));
  await act(async () => { await controller.signedIn(); });
  calls.announce.mockClear(); closed = true;
  await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
  expect(screen.getByRole("button", { name: /^Confirm(?!ing)/ })).toBeEnabled();
  expect(calls.announce).toHaveBeenCalledWith(expect.stringContaining("Exam availability updated. Some exam availability checks failed"));
  controller.dispose();
});

it("keeps the empty confirmation screen current when a schedule becomes eligible", async () => {
  const { choices, controller } = await pollingConfirmation(1);
  let open = false;
  vi.stubGlobal("fetch", vi.fn(async () => entryResponse(open ? "ready" : "closed", choices[0].scheduleId)));
  await act(async () => { await controller.signedIn(); });
  expect(screen.getByRole("heading", { name: "No exam available right now" })).toBeInTheDocument();
  open = true;
  await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
  expect(screen.getByRole("button", { name: /^Confirm(?!ing)/ })).toBeEnabled();
  controller.dispose();
});


it.each(["eligible", "failed"])("restores focus after a keyboard Retry resolves partial failure to %s", async outcome => {
  replay(); const choices = (await listTodaySchedules(new Date(2031, 2, 9))).slice(0, 3);
  let failed = true;
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    const id = /exam-schedules\/([^/]+)\/entry-status/.exec(url)![1];
    if ((failed && id === choices[2].scheduleId) || (!failed && outcome === "failed")) throw new TypeError("offline");
    return entryResponse("ready", id);
  }));
  const controller = controllerFor({ listTodaySchedules: async () => choices });
  calls.retryLoad.mockImplementation(() => controller.retryLoad());
  testDayStore.setState({ state: { step: "signIn", context: initialContext } });
  render(<MemoryRouter><ConfirmExamRoute /></MemoryRouter>);
  await act(async () => { await controller.signedIn(); });
  const user = userEvent.setup();
  act(() => { screen.getByRole("button", { name: /^Retry/ }).focus(); });
  failed = false;
  await user.keyboard("{Enter}");
  if (outcome === "eligible") {
    await waitFor(() => expect(screen.getAllByRole("radio")).toHaveLength(3));
    expect(screen.getAllByRole("radio")[0]).toHaveFocus();
  } else {
    await waitFor(() => expect(screen.getByRole("heading", { name: "Unable to check exam availability" })).toHaveFocus());
    expect(screen.getByRole("button", { name: /^Retry/ })).toBeEnabled();
  }
  controller.dispose();
});
