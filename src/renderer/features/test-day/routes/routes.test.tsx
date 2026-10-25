import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ApiFailure } from "@/api/client";
import { expectNoAxeViolations } from "@/shared/ui/testing/expectNoAxeViolations";
import { useAuthStore } from "@/features/auth/store/authStore";
import type { Ports } from "@/features/device-check/machine/types";
import { testDayStore } from "../store/testDayStore";
import { initialContext, initialState, type Context, type Step } from "../machine/types";
import { NOW, devicesOk, enrollment, later, status } from "../machine/fixtures";
import { testDay } from "../strings";

// Controller thật nói chuyện với mạng — ở test màn hình chỉ cần biết màn gọi gì.
const controller = vi.hoisted(() => ({
  signedIn: vi.fn(async () => {}),
  retryLoad: vi.fn(async () => {}),
  confirmExam: vi.fn(async () => {}),
  chooseAnother: vi.fn(),
  devicesDone: vi.fn(async () => {}),
  start: vi.fn(async () => {}),
  signOut: vi.fn(),
  dispose: vi.fn(),
}));
const signOutAll = vi.hoisted(() => vi.fn());
vi.mock("../runtime", () => ({ testDayController: controller, signOutAll }));

const login = vi.hoisted(() => vi.fn());
vi.mock("@/api/auth", () => ({ login }));

// Đồng hồ server cố định để chữ giờ / đếm ngược tất định.
vi.mock("@/lib/time/serverClock", () => {
  const clock = { now: () => NOW, offsetMs: () => 0, sync: () => {} };
  return { serverClock: clock, createServerClock: () => clock };
});

const { SignInRoute } = await import("./SignInRoute");
const { ConfirmExamRoute } = await import("./ConfirmExamRoute");
const { WaitCheckInRoute } = await import("./WaitCheckInRoute");
const { DevicesRoute } = await import("./DevicesRoute");
const { StartExamRoute } = await import("./StartExamRoute");
const { EndedRoute } = await import("./EndedRoute");

const ctrl = (key: string) => fireEvent.keyDown(window, { key, ctrlKey: true });

function seed(step: Step, context: Partial<Context> = {}) {
  testDayStore.setState({ state: { step, context: { ...initialContext, ...context } } });
}

function renderScreen(ui: React.ReactElement) {
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>{ui}</MemoryRouter>
    </QueryClientProvider>,
  );
}

const one = enrollment("enr-1");
const two = enrollment("enr-2", { subjectCode: "SWR302", examName: "Midterm", room: "BE-302", seat: "3" });

beforeEach(() => {
  vi.clearAllMocks();
  useAuthStore.setState({
    user: { id: "SE180291", fullName: "Student Name", email: "s@fpt.edu.vn", role: "student" },
  });
});
afterEach(() => {
  cleanup(); // gỡ màn trước khi reset store, tránh cập nhật ngoài act()
  testDayStore.setState({ state: initialState });
  useAuthStore.setState({ user: null });
});

describe("TD-01 Sign in", () => {
  it("has no axe violations and no identity strip", async () => {
    const { container } = renderScreen(<SignInRoute />);
    expect(screen.getByRole("heading", { level: 1, name: testDay.signIn.title })).toBeInTheDocument();
    expect(screen.queryByText(testDay.identity.connected)).toBeNull();
    await expectNoAxeViolations(container);
  });

  it("shows MSG01 for empty fields and does not call the API", async () => {
    renderScreen(<SignInRoute />);
    ctrl("Enter");
    expect(await screen.findByText(testDay.signIn.errRequired("Email"))).toBeInTheDocument();
    expect(login).not.toHaveBeenCalled();
  });

  it("wrong password: shows MSG03, keeps the email, clears the password", async () => {
    login.mockRejectedValueOnce(new ApiFailure({ kind: "unauthorized" }));
    renderScreen(<SignInRoute />);
    fireEvent.change(screen.getByLabelText(testDay.signIn.email), { target: { value: "s@fpt.edu.vn" } });
    fireEvent.change(screen.getByLabelText(testDay.signIn.password), { target: { value: "wrong" } });
    fireEvent.submit(document.getElementById("signin")!);
    expect(await screen.findByText(new RegExp(testDay.signIn.errInvalid))).toBeInTheDocument();
    expect(screen.getByLabelText(testDay.signIn.email)).toHaveValue("s@fpt.edu.vn");
    expect(screen.getByLabelText(testDay.signIn.password)).toHaveValue("");
    expect(controller.signedIn).not.toHaveBeenCalled();
  });

  it("signs in and hands over to the flow (no exam session is started here)", async () => {
    login.mockResolvedValueOnce({
      token: "t",
      user: { id: "SE180291", fullName: "Student Name", email: "s@fpt.edu.vn", role: "student" },
    });
    renderScreen(<SignInRoute />);
    fireEvent.change(screen.getByLabelText(testDay.signIn.email), { target: { value: "s@fpt.edu.vn" } });
    fireEvent.change(screen.getByLabelText(testDay.signIn.password), { target: { value: "ok" } });
    ctrl("Enter");
    await waitFor(() => expect(controller.signedIn).toHaveBeenCalledTimes(1));
  });

  it("offers a retry when the exams could not be loaded", () => {
    seed("loading", { error: "load" });
    renderScreen(<SignInRoute />);
    fireEvent.click(screen.getByRole("button", { name: /Try again/ }));
    expect(controller.retryLoad).toHaveBeenCalled();
  });
});

describe("TD-02 Confirm exam", () => {
  it("one exam: a card to confirm with Ctrl+Enter", async () => {
    seed("confirmExam", { enrollments: [one, later], availableIds: ["enr-1"] });
    const { container } = renderScreen(<ConfirmExamRoute />);
    expect(screen.getByRole("heading", { level: 1, name: testDay.confirm.titleOne })).toBeInTheDocument();
    expect(screen.getByText("BE-301")).toBeInTheDocument();
    expect(screen.queryByRole("radio")).toBeNull();
    ctrl("Enter");
    expect(controller.confirmExam).toHaveBeenCalledWith("enr-1");
    await expectNoAxeViolations(container);
  });

  it("several exams: radio list, later ones disabled with the reason", async () => {
    seed("confirmExam", { enrollments: [one, two, later], availableIds: ["enr-1", "enr-2"] });
    const { container } = renderScreen(<ConfirmExamRoute />);
    const group = screen.getByRole("group", { name: testDay.confirm.legend });
    const radios = within(group).getAllByRole("radio");
    expect(radios).toHaveLength(3);
    expect(radios[2]).toBeDisabled();
    expect(within(group).getByText(/Opens for check-in at/)).toBeInTheDocument();
    fireEvent.click(radios[1]);
    ctrl("Enter");
    expect(controller.confirmExam).toHaveBeenCalledWith("enr-2");
    await expectNoAxeViolations(container);
  });

  it("no exam now: names the next exam, Log out is the action", async () => {
    seed("noExam", { enrollments: [later], availableIds: [] });
    const { container } = renderScreen(<ConfirmExamRoute />);
    expect(screen.getByRole("heading", { level: 1, name: testDay.noExam.title })).toBeInTheDocument();
    expect(screen.getByText(/Your next exam: PRO192 Final exam/)).toBeInTheDocument();
    ctrl("Enter");
    expect(signOutAll).toHaveBeenCalled();
    await expectNoAxeViolations(container);
  });
});

describe("TD-03 Wait for check-in", () => {
  it("shows MSG11, the action is disabled, no 'choose another' with one exam", async () => {
    seed("waitCheckIn", { enrollments: [one], availableIds: ["enr-1"], enrollment: one, status: status() });
    const { container } = renderScreen(<WaitCheckInRoute />);
    expect(screen.getByText(testDay.checkIn.msg11)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: testDay.checkIn.action })).toHaveAttribute("aria-disabled", "true");
    expect(screen.queryByRole("button", { name: testDay.checkIn.chooseAnother })).toBeNull();
    await expectNoAxeViolations(container);
  });

  it("offers 'choose another exam' when there are several", () => {
    seed("waitCheckIn", { enrollments: [one, two], availableIds: ["enr-1", "enr-2"], enrollment: one, status: status() });
    renderScreen(<WaitCheckInRoute />);
    fireEvent.click(screen.getByRole("button", { name: testDay.checkIn.chooseAnother }));
    expect(controller.chooseAnother).toHaveBeenCalled();
  });
});

function fakeDevicePorts(cameraOk: boolean): Ports {
  return {
    camera: {
      list: async () => (cameraOk ? [{ deviceId: "cam-1", label: "Cam" }] : []),
      probe: async () => ({ ok: true, gestureAvailable: true }),
    },
    audio: {
      list: async () => [{ deviceId: "out-1", label: "Speaker" }],
      playTone: async () => {},
      stop: () => {},
    },
    announce: () => {},
  };
}

describe("TD-04 Check devices", () => {
  beforeEach(() => {
    seed("devices", { enrollment: one, status: status({ status: "checkedIn" }) });
  });

  it("hosts the device check with one <h1> and the main action in the footer", async () => {
    const { container } = renderScreen(<DevicesRoute ports={fakeDevicePorts(true)} />);
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByRole("button", { name: /Start check/ })).toBeInTheDocument();
    await expectNoAxeViolations(container);
  });

  it("reports the result when the check is done", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      renderScreen(<DevicesRoute ports={fakeDevicePorts(true)} />);
      ctrl("Enter"); // intro → camera → cameraOk
      await screen.findByRole("button", { name: /^Continue/ });
      ctrl("Enter"); // → audio
      await screen.findByRole("button", { name: /Answer with/ });
      ctrl("1"); // heard → done
      await screen.findByRole("button", { name: /^Continue/ });
      ctrl("Enter"); // done → go now
      await waitFor(() =>
        expect(controller.devicesDone).toHaveBeenCalledWith({ ...devicesOk, cameraDeviceId: "cam-1" }),
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it("continues without a camera and reports it", async () => {
    renderScreen(<DevicesRoute ports={fakeDevicePorts(false)} />);
    ctrl("Enter");
    fireEvent.click(await screen.findByRole("button", { name: /Continue without camera/ }));
    await screen.findByRole("button", { name: /Answer with/ });
    ctrl("1");
    await screen.findByRole("button", { name: /^Continue/ });
    ctrl("Enter");
    await waitFor(() =>
      expect(controller.devicesDone).toHaveBeenCalledWith({
        cameraOk: false,
        gestureAvailable: false,
        audioOk: true,
        cameraDeviceId: null,
        audioOutputDeviceId: "out-1",
      }),
    );
  });

  it("offers a retry when the report fails", () => {
    seed("devices", { enrollment: one, status: status({ status: "checkedIn" }), error: "deviceReport" });
    renderScreen(<DevicesRoute ports={fakeDevicePorts(true)} />);
    expect(screen.getAllByText(new RegExp(testDay.devices.reportError)).length).toBeGreaterThan(0);
  });
});

describe("TD-05 Start exam", () => {
  const MIN = 60_000;

  it("waiting: MSG29 and a countdown, Start is disabled", async () => {
    seed("waitOpen", { enrollment: one, deviceResult: devicesOk, status: status({ status: "devicesChecked" }) });
    const { container } = renderScreen(<StartExamRoute />);
    expect(screen.getByRole("heading", { level: 1, name: testDay.start.titleWaiting })).toBeInTheDocument();
    expect(screen.getByText(/The exam opens at/)).toBeInTheDocument();
    expect(screen.getByText("10:00")).toBeInTheDocument(); // opens 10 min after NOW
    const start = screen.getByRole("button", { name: testDay.start.action });
    expect(start).toHaveAttribute("aria-disabled", "true");
    ctrl("Enter");
    expect(controller.start).not.toHaveBeenCalled();
    await expectNoAxeViolations(container);
  });

  it("ready: MSG30, Ctrl+Enter starts", async () => {
    seed("ready", {
      enrollment: enrollment("enr-1", {
        shiftStart: new Date(NOW - MIN).toISOString(),
        shiftEnd: new Date(NOW + 89.5 * MIN).toISOString(),
      }),
      deviceResult: devicesOk,
      status: status({ status: "devicesChecked", examOpen: true }),
    });
    const { container } = renderScreen(<StartExamRoute />);
    expect(screen.getByText(testDay.start.msg30)).toBeInTheDocument();
    ctrl("Enter");
    expect(controller.start).toHaveBeenCalled();
    await expectNoAxeViolations(container);
  });

  it("late: MSG31 with the minutes left in the shift", () => {
    seed("ready", {
      enrollment: enrollment("enr-1", {
        shiftStart: new Date(NOW - 75 * MIN).toISOString(),
        shiftEnd: new Date(NOW + 15 * MIN).toISOString(),
      }),
      deviceResult: { ...devicesOk, cameraOk: false, gestureAvailable: false },
      status: status({ status: "devicesChecked", examOpen: true }),
    });
    renderScreen(<StartExamRoute />);
    expect(screen.getAllByText(/You will have 15 minutes/).length).toBeGreaterThan(0);
    expect(screen.getByText(testDay.start.inputKeyboard)).toBeInTheDocument();
    expect(screen.getByText(testDay.identity.noCamera)).toBeInTheDocument();
  });

  it("start error: says the exam has not started and keeps Start available", () => {
    seed("ready", {
      enrollment: enrollment("enr-1", { shiftStart: new Date(NOW - MIN).toISOString() }),
      deviceResult: devicesOk,
      status: status({ status: "devicesChecked", examOpen: true }),
      error: "start",
    });
    renderScreen(<StartExamRoute />);
    expect(screen.getByText(new RegExp(testDay.start.errStart))).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Start exam/ })).not.toHaveAttribute("aria-disabled");
  });
});

describe("Ended", () => {
  it.each([
    ["shiftEnded", testDay.ended.title.shiftEnded],
    ["cancelled", testDay.ended.title.cancelled],
  ] as const)("%s → %s", async (endedReason, title) => {
    seed("ended", { enrollment: one, endedReason });
    const { container } = renderScreen(<EndedRoute />);
    expect(screen.getByRole("heading", { level: 1, name: title })).toBeInTheDocument();
    act(() => ctrl("Enter"));
    expect(signOutAll).toHaveBeenCalled();
    await expectNoAxeViolations(container);
  });
});
