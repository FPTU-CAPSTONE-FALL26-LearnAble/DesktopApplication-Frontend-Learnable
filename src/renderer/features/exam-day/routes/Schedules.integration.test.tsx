import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { listTodaySchedules } from "@/api/testDay";
import { schedulesProvider as provider, scheduleResponse } from "@/api/schedulesProviderFixtures";
import { ConfirmExamRoute } from "./ConfirmExamRoute";
import { testDayStore } from "../store/testDayStore";
import { initialContext, type TestDayPorts } from "../machine/types";
import { createTestDayController } from "../machine/controller";
import { useAuthStore } from "@/features/auth";
import { tokenStore } from "@/lib/auth/tokenStore";
import { SignInRoute } from "./SignInRoute";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const calls = vi.hoisted(() => ({ confirmExam: vi.fn(), retryLoad: vi.fn(), refreshSchedules: vi.fn() }));
vi.mock("../runtime", () => ({ testDayController: calls, signOutAll: vi.fn() }));
beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date(2031, 2, 9, 8)); });
afterEach(async () => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); vi.resetAllMocks(); await tokenStore.clear(); useAuthStore.setState({ user: null }); });

function replay(pages = provider.pages) {
  const fetcher = vi.fn();
  for (const page of pages) fetcher.mockResolvedValueOnce(scheduleResponse(page));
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
  fireEvent.click(screen.getAllByRole("radio")[20]);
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
      api: { listTodaySchedules, getEnrollmentStatus: vi.fn(), reportDeviceCheck: vi.fn(), startEnrollment: vi.fn(), isNotStartable: () => false, ...api },
      events: { subscribe: () => () => {} }, clock: { now: () => Date.now() },
    },
    getState: () => testDayStore.getState().state,
    dispatch: (event) => testDayStore.getState().dispatch(event),
  });
}

it("shows empty schedules, loading and a retryable page failure through the controller", async () => {
  testDayStore.setState({ state: { step: "signIn", context: initialContext } });
  let resolveFirst!: (response: Response) => void;
  const first = new Promise<Response>((resolve) => { resolveFirst = resolve; });
  vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(first).mockRejectedValueOnce(new TypeError("offline")));
  const controller = controllerFor();
  render(<MemoryRouter><ConfirmExamRoute /></MemoryRouter>);
  let pending!: Promise<void>;
  act(() => { pending = controller.signedIn(); });
  expect(screen.getByText("Loading your exams…")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: /Confirming/ })).toBeDisabled();
  await act(async () => { resolveFirst(scheduleResponse(provider.pages[0])); await pending; });
  expect(screen.getByText(/Error: Your exams could not be loaded/)).toBeInTheDocument();
  calls.retryLoad.mockImplementation(() => controller.retryLoad());
  replay([provider.empty]);
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: /^Try again/ })); });
  expect(screen.getByRole("heading", { name: "There is no exam for you right now" })).toBeInTheDocument();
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
  calls.confirmExam.mockImplementation(id => controller.confirmExam(id));
  calls.refreshSchedules.mockImplementation(() => controller.refreshSchedules());
  testDayStore.setState({ state: { step: "signIn", context: initialContext } });
  render(<MemoryRouter><ConfirmExamRoute /></MemoryRouter>);
  await act(async () => { await controller.signedIn(); });
  expect(screen.getAllByRole("radio")[0]).toBeChecked();
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: /^Confirm exam/ })); });
  expect(testDayStore.getState().state.context.enrollment?.scheduleId).toBe(provider.scheduleIds[0]);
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
