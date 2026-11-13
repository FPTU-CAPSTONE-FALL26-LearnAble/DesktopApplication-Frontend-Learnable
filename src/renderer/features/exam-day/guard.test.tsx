import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { TEST_DAY_PATHS, TestDayGuard, expectedPath } from "./guard";
import { testDayStore } from "./store/testDayStore";
import { initialContext, initialState, type MachineState, type Step } from "./machine/types";
import { attempt, schedule, entry, devicesOk } from "./machine/fixtures";
import { createTestDayController } from "./machine/controller";
import { StartExamRoute } from "./routes/StartExamRoute";
import { testDay } from "./strings";

const at = (step: Step, context = initialContext): MachineState => ({ step, context });

afterEach(() => {
  cleanup(); // gỡ cây trước khi reset store, tránh cập nhật ngoài act()
  testDayStore.setState({ state: initialState });
});

describe("expectedPath", () => {
  it.each([
    ["signIn", TEST_DAY_PATHS.signIn],
    ["confirmExam", TEST_DAY_PATHS.confirmExam],
    ["noExam", TEST_DAY_PATHS.confirmExam],
    ["waitCheckIn", TEST_DAY_PATHS.waitCheckIn],
    ["devices", TEST_DAY_PATHS.devices],
    ["waitOpen", TEST_DAY_PATHS.start],
    ["ready", TEST_DAY_PATHS.start],
    ["starting", TEST_DAY_PATHS.start],
    ["startError", TEST_DAY_PATHS.start],
    ["ended", TEST_DAY_PATHS.ended],
  ] as const)("%s → %s", (step, path) => {
    expect(expectedPath(at(step))).toBe(path);
  });

  it("stays put while loading", () => {
    expect(expectedPath(at("loading"))).toBeNull();
  });

  it("sends a running exam to its attempt", () => {
    expect(expectedPath(at("inExam", { ...initialContext, attempt }))).toBe("/thi/sess-1");
  });
});

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route element={<TestDayGuard />}>
          <Route path={TEST_DAY_PATHS.signIn} element={<p>SIGN IN</p>} />
          <Route path={TEST_DAY_PATHS.confirmExam} element={<p>CONFIRM</p>} />
          <Route path={TEST_DAY_PATHS.devices} element={<p>DEVICES</p>} />
          <Route path={TEST_DAY_PATHS.start} element={<p>START</p>} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
}

describe("TestDayGuard", () => {
  it("replaces waiting with the live exam route after automatic attempt acknowledgement", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const waiting = entry("sch-1", { state: "WaitingForOpen", attendanceStatus: "Present", canEnterWaitingRoom: true });
    let current = waiting;
    let finish!: (value: typeof attempt) => void;
    const admit = vi.fn((_scheduleId: string) => new Promise<typeof attempt>((resolve) => { finish = resolve; }));
    const controller = createTestDayController({
      getState: () => testDayStore.getState().state,
      dispatch: (event) => testDayStore.getState().dispatch(event),
      ports: { protectedAdmission: admit, api: {
        listTodaySchedules: async () => [schedule("sch-1")],
        getScheduleStatus: async () => current,
      } },
    });
    await controller.signedIn(); await controller.confirmExam("sch-1");
    render(<MemoryRouter initialEntries={[TEST_DAY_PATHS.devices]}><Routes><Route element={<TestDayGuard />}>
      <Route path={TEST_DAY_PATHS.devices} element={<p>DEVICES</p>} />
      <Route path={TEST_DAY_PATHS.start} element={<StartExamRoute />} />
      <Route path="/thi/:attemptId" element={<p>LIVE EXAM</p>} />
    </Route></Routes></MemoryRouter>);
    await act(async () => { await controller.devicesDone(devicesOk); });
    expect(screen.getByRole("heading", { name: testDay.start.titleWaiting })).toBeInTheDocument();
    expect(admit).not.toHaveBeenCalled();
    current = { ...waiting, state: "ReadyToStart", scheduleStatus: "Open", canStartExam: true };
    await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
    expect(screen.getByRole("heading", { name: testDay.start.titleOpening })).toBeInTheDocument();
    expect(screen.queryByText("LIVE EXAM")).not.toBeInTheDocument();
    await act(async () => { finish(attempt); });
    expect(screen.getByText("LIVE EXAM")).toBeInTheDocument();
    expect(admit).toHaveBeenCalledExactlyOnceWith("sch-1", undefined);
    controller.dispose();
    vi.useRealTimers();
  });

  it("sends a deep link to the step the flow is on", () => {
    testDayStore.setState({ state: at("devices") });
    renderAt(TEST_DAY_PATHS.start);
    expect(screen.getByText("DEVICES")).toBeInTheDocument();
  });

  it("renders the route when it matches the step", () => {
    testDayStore.setState({ state: at("confirmExam") });
    renderAt(TEST_DAY_PATHS.confirmExam);
    expect(screen.getByText("CONFIRM")).toBeInTheDocument();
  });

  it("keeps the current screen while loading", () => {
    testDayStore.setState({ state: at("loading") });
    renderAt(TEST_DAY_PATHS.confirmExam);
    expect(screen.getByText("CONFIRM")).toBeInTheDocument();
  });

  it("follows the flow when the step changes", async () => {
    testDayStore.setState({ state: at("devices") });
    renderAt(TEST_DAY_PATHS.devices);
    expect(screen.getByText("DEVICES")).toBeInTheDocument();
    act(() => testDayStore.setState({ state: at("ready") }));
    expect(await screen.findByText("START")).toBeInTheDocument();
  });
});
