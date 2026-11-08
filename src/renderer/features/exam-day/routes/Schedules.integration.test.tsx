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
  for (const label of ["Subject code", "Subject name", "Duration", "Seat"]) {
    expect(within(screen.getByText(label).parentElement!).getByText("Unknown")).toBeInTheDocument();
  }
  replay(provider.updatedPages);
  await act(async () => {
    await load();
    const state = testDayStore.getState().state;
    testDayStore.setState({ state: { ...state, context: { ...state.context, enrollments: [...state.context.enrollments].reverse() } } });
  });
  expect(screen.getAllByRole("radio")[0]).toBeChecked();
  expect(within(screen.getByText("Seat").parentElement!).getByText("CONTRACT-21")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: /^Confirm exam/ }));
  expect(calls.confirmExam).toHaveBeenCalledWith(provider.scheduleIds[20]);
  expect(calls.confirmExam).not.toHaveBeenCalledWith(provider.enrollmentIds[20]);
});

function controllerFor(api: Partial<TestDayPorts["api"]> = {}) {
  return createTestDayController({
    ports: {
      api: { listTodaySchedules, getScheduleStatus, getEnrollmentStatus: vi.fn(), reportDeviceCheck: vi.fn(), startEnrollment: vi.fn(), isNotStartable: () => false, ...api },
      events: { subscribe: () => () => {} }, clock: { now: () => Date.now() },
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
  expect(screen.queryByRole("button", { name: /^Confirm exam/ })).toBeNull();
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

it("selects a schedule without inventing enrollment identity or requesting a legacy enrollment route", async () => {
  replay();
  await load();
  const legacyStatus = vi.fn();
  const controller = createTestDayController({
    ports: {
      api: { listTodaySchedules, getEnrollmentStatus: legacyStatus, reportDeviceCheck: vi.fn(), startEnrollment: vi.fn(), isNotStartable: () => false },
      events: { subscribe: () => () => {} },
      clock: { now: () => Date.now() },
    },
    getState: () => testDayStore.getState().state,
    dispatch: (event) => testDayStore.getState().dispatch(event),
  });
  await controller.confirmExam(provider.scheduleIds[20]);
  expect(testDayStore.getState().state.context.enrollment).toMatchObject({ scheduleId: provider.scheduleIds[20], enrollmentId: null });
  expect(legacyStatus).not.toHaveBeenCalled();
  render(<MemoryRouter><ConfirmExamRoute /></MemoryRouter>);
  expect(screen.getByText("Your exam is selected. Exam entry is currently unavailable.")).toBeInTheDocument();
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
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: /^Confirm exam/ })); });
  expect(testDayStore.getState().state.context.enrollment?.scheduleId).toBe(provider.scheduleIds[0]);
  controller.dispose();
});

it.each(provider.failures)("returns a rejected schedule session to visible sign-in ($path)", async (failure) => {
  await tokenStore.set("rejected-schedule-token");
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

it.each(["not-checked-in", "waiting-for-open", "ready", "in-progress", "submitted", "checked-out", "cancelled", "closed", "draft"])("checks provider %s before offering a choice", async name => {
  replay(); const choices = await listTodaySchedules(new Date(2031, 2, 9));
  testDayStore.setState({ state: { step: "signIn", context: initialContext } });
  vi.stubGlobal("fetch", vi.fn(async () => entryResponse(name, choices[0].scheduleId)));
  const controller = controllerFor({ listTodaySchedules: async () => [choices[0]] });
  render(<MemoryRouter><ConfirmExamRoute /></MemoryRouter>);
  await act(async () => { await controller.signedIn(); });
  if (["not-checked-in", "waiting-for-open", "ready", "in-progress"].includes(name)) {
    expect(screen.getByRole("button", { name: /^Confirm exam/ })).toBeEnabled();
    if (name === "not-checked-in") expect(screen.getByText("Waiting for check-in")).toBeInTheDocument();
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
    expect(screen.getByRole("button", { name: /^Confirm exam/ })).toBeEnabled();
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
  const start = vi.fn();
  const controller = controllerFor({ listTodaySchedules: async () => choices, startEnrollment: start });
  calls.retryLoad.mockImplementation(() => controller.retryLoad());
  render(<MemoryRouter><ConfirmExamRoute /></MemoryRouter>);
  await act(async () => { await controller.signedIn(); });
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: /^Retry/ })); });
  expect(screen.getByRole("button", { name: /^Confirm exam/ })).toBeEnabled();
  const status = testDayStore.getState().state.context.availabilityStatuses![choices[0].scheduleId];
  const providerStatus = JSON.parse(__ENTRY_PROVIDER_CASES__.cases.find(c => c.name === "in-progress")!.response).data;
  expect(status.attemptId).toBe(providerStatus.attemptId);
  expect(start).not.toHaveBeenCalled();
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
