import { DEFAULT_GESTURE_SETTINGS } from "@shared/domain/gestures";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ApiFailure } from "@/api/client";
import { expectNoAxeViolations } from "@/shared/ui/testing/expectNoAxeViolations";
import { useAuthStore } from "@/features/auth";
import { deviceCheckStrings, type Ports } from "@/features/device-check";
import { testDayStore } from "../store/testDayStore";
import { initialContext, initialState, type Context, type Step } from "../machine/types";
import { NOW, devicesOk, entry, schedule, later } from "../machine/fixtures";
import { testDay } from "@/strings";

// Controller thật nói chuyện với mạng — ở test màn hình chỉ cần biết màn gọi gì.
const controller = vi.hoisted(() => ({
  signedIn: vi.fn(async () => {}),
  updateGestureSettings: vi.fn(async () => {}),
  retryLoad: vi.fn(async () => {}),
  confirmExam: vi.fn(async () => {}),
  chooseAnother: vi.fn(),
  devicesDone: vi.fn(async () => {}),
  retryStart: vi.fn(async () => {}),
  retryConsent: vi.fn(async () => {}),
  acceptConsent: vi.fn(async () => {}),
  signOut: vi.fn(),
  dispose: vi.fn(),
}));
const signOutAll = vi.hoisted(() => vi.fn());
const readCameraRule = vi.hoisted(() => vi.fn(async (): Promise<"required" | "flag" | "optional"> => "flag"));
vi.mock("../runtime", () => ({ testDayController: controller, signOutAll, readCameraRule }));

const login = vi.hoisted(() => vi.fn());
const currentUser = vi.hoisted(() => vi.fn());
vi.mock("@/api/auth", () => ({ login, currentUser }));
// The gesture configuration has its own replayed test; here it is unreadable and the built-in settings apply.
vi.mock("@/api/gestureConfiguration", () => ({ readGestureConfiguration: async () => { throw new Error("not under test"); } }));
const announcements = vi.hoisted(() => vi.fn());
vi.mock("@/shared/a11y/announcer", () => ({ announce: announcements }));

// Đồng hồ server cố định để chữ giờ / đếm ngược tất định.
vi.mock("@/lib/time/serverClock", () => {
  const clock = { now: () => NOW, offsetMs: () => 0, sync: () => {} };
  return { serverClock: clock, createServerClock: () => clock };
});

const { SignInRoute } = await import("./SignInRoute");
const { GestureUpdateRoute } = await import("./GestureUpdateRoute");
const { ConfirmExamRoute } = await import("./ConfirmExamRoute");
const { WaitCheckInRoute } = await import("./WaitCheckInRoute");
const { DevicesRoute, CAMERA_RULE_RETRY_MS } = await import("./DevicesRoute");
const { StartExamRoute } = await import("./StartExamRoute");
const { ConsentRoute } = await import("./ConsentRoute");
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

const one = schedule("sch-1");
const two = schedule("sch-2", { subjectCode: "SWR302", examName: "Midterm", room: "BE-302", seat: "3" });

beforeEach(() => {
  vi.clearAllMocks();
  readCameraRule.mockResolvedValue("flag");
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
  /** The screen opens on face sign-in; the password form is one press away. */
  function renderPasswordForm() {
    renderScreen(<SignInRoute />);
    fireEvent.click(screen.getByRole("button", { name: testDay.faceSignIn.usePassword }));
  }

  it("opens on face sign-in for every student, even after a password sign-in on this computer", async () => {
    localStorage.setItem("learnable.signIn.lastMethod", "password");
    renderScreen(<SignInRoute />);
    const face = screen.getByRole("button", { name: testDay.faceSignIn.button });
    expect(face).toHaveAccessibleDescription(testDay.faceSignIn.notice);
    expect(screen.queryByLabelText(testDay.signIn.email)).toBeNull();
    await waitFor(() => expect(face).toHaveFocus());
    localStorage.clear();
  });

  it("opens the password form at once when the last sign-in ended, keeping face sign-in above it", () => {
    useAuthStore.setState({ user: null, signInEnded: true });
    renderScreen(<SignInRoute />);
    expect(screen.getByLabelText(testDay.signIn.email)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: testDay.faceSignIn.button })).toBeInTheDocument();
    useAuthStore.setState({ signInEnded: false });
  });

  it("shows only the password form in a build without face sign-in", () => {
    vi.stubEnv("VITE_FACE_SIGN_IN", "false");
    renderScreen(<SignInRoute />);
    expect(screen.getByLabelText(testDay.signIn.email)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: testDay.faceSignIn.button })).toBeNull();
    expect(screen.queryByText(testDay.faceSignIn.notice)).toBeNull();
    vi.unstubAllEnvs();
  });

  it("with Read aloud on, speaks interactive controls on Tab without making static text focusable", async () => {
    const { a11ySettingsStore, startReadAloud } = await import("@/features/a11y-profile");
    const speak = vi.fn();
    vi.stubGlobal("speechSynthesis", { speak, cancel: vi.fn() });
    vi.stubGlobal("SpeechSynthesisUtterance", class { lang = ""; rate = 1; constructor(public text: string) {} });
    const user = userEvent.setup();
    a11ySettingsStore.setState({ readAloud: true });
    const stop = startReadAloud();
    try {
      renderPasswordForm();
      await waitFor(() => expect(screen.getByLabelText(testDay.signIn.email)).toHaveFocus());
      (document.activeElement as HTMLElement).blur();
      speak.mockClear();
      // The header's language switch (two buttons) and Accessibility button come first, then the face button and the form.
      for (let i = 0; i < 9; i += 1) await user.tab();
      const spoken = speak.mock.calls.map(([utterance]) => utterance.text as string);
      const s = testDay.signIn;
      expect(spoken).toEqual(expect.arrayContaining([
        `${s.formLabel}. ${s.email}. Edit text. Blank. Required`,
        `${s.password}. Password field. Blank. Required`,
        `${s.showPassword}. Button. Not pressed`,
        `${s.action}. Button. Shortcut Control + Enter`,
      ]));
      // Static text/headings stay out of the Tab order.
      expect(screen.getByText(s.next)).not.toHaveAttribute("tabindex");
      // The form's name is said once, on entering it, not again for the password.
      expect(spoken.filter((text) => text.includes(s.formLabel))).toHaveLength(1);

      await user.click(screen.getByRole("button", { name: s.showPassword }));
      expect(speak.mock.lastCall?.[0].text).toBe(`${s.showPassword}. Button. Pressed`);
    } finally {
      stop();
      a11ySettingsStore.setState({ readAloud: false });
      vi.unstubAllGlobals();
    }
  });

  it("focuses entry context once and only repeats it on request", () => {
    renderScreen(<SignInRoute />);
    const heading = screen.getByRole("heading", { name: testDay.signIn.title });
    expect(heading).toHaveFocus();
    expect(heading).toHaveAccessibleDescription(testDay.faceSignIn.lead);
    expect(announcements).not.toHaveBeenCalled();
    ctrl("5");
    expect(announcements).toHaveBeenCalledOnce();
  });

  it("has no axe violations and no identity strip", async () => {
    const { container } = renderScreen(<SignInRoute />);
    expect(screen.getByRole("heading", { level: 1, name: testDay.signIn.title })).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: testDay.identity.label })).toBeNull();
    await expectNoAxeViolations(container);
  });

  it("shows MSG01 for empty fields and does not call the API", async () => {
    renderPasswordForm();
    ctrl("Enter");
    expect(await screen.findByText(testDay.signIn.errRequired(testDay.signIn.email))).toBeInTheDocument();
    expect(login).not.toHaveBeenCalled();
    expect(screen.getByLabelText(testDay.signIn.email)).toHaveFocus();
    expect(announcements).not.toHaveBeenCalled();
  });

  it("wrong password: shows MSG03, keeps the email, clears the password", async () => {
    login.mockRejectedValueOnce(new ApiFailure({ kind: "unauthorized" }));
    renderPasswordForm();
    fireEvent.change(screen.getByLabelText(testDay.signIn.email), { target: { value: "s@fpt.edu.vn" } });
    fireEvent.change(screen.getByLabelText(testDay.signIn.password), { target: { value: "wrong" } });
    screen.getByLabelText(testDay.signIn.password).focus();
    fireEvent.submit(document.getElementById("signin")!);
    expect(await screen.findByText(new RegExp(testDay.signIn.errInvalid))).toBeInTheDocument();
    expect(screen.getByLabelText(testDay.signIn.email)).toHaveValue("s@fpt.edu.vn");
    expect(screen.getByLabelText(testDay.signIn.password)).toHaveValue("");
    expect(controller.signedIn).not.toHaveBeenCalled();
    expect(document.getElementById("signin-server-error")).toHaveFocus();
    expect(screen.getByLabelText(testDay.signIn.password)).toHaveAccessibleDescription(`${testDay.common.errorPrefix} ${testDay.signIn.errInvalid} ${testDay.signIn.passwordAgain}`);
    expect(announcements).not.toHaveBeenCalled();
  });

  it("signs in and hands over to the flow (no exam session is started here)", async () => {
    login.mockResolvedValueOnce({
      accessToken: "t",
      user: { id: "SE180291", fullName: "Student Name", email: "s@fpt.edu.vn", role: "student" },
    });
    currentUser.mockResolvedValueOnce({ id: "SE180291", fullName: "Student Name", email: "s@fpt.edu.vn", role: "student" });
    renderPasswordForm();
    fireEvent.change(screen.getByLabelText(testDay.signIn.email), { target: { value: "s@fpt.edu.vn" } });
    fireEvent.change(screen.getByLabelText(testDay.signIn.password), { target: { value: "ok" } });
    ctrl("Enter");
    await waitFor(() => expect(controller.signedIn).toHaveBeenCalledTimes(1));
  });

  it("offers a retry when the exams could not be loaded", () => {
    seed("loading", { error: "load" });
    renderPasswordForm();
    fireEvent.click(screen.getByRole("button", { name: /Try again/ }));
    expect(controller.retryLoad).toHaveBeenCalled();
  });
});

describe("TD-02 Confirm exam", () => {
  it("speaks a failed entry-status check once, through the shell's alert", () => {
    seed("confirmExam", { enrollment: one, enrollments: [one], availableIds: ["sch-1"] });
    renderScreen(<ConfirmExamRoute />);
    announcements.mockClear();
    act(() => seed("loading", { enrollment: one, enrollments: [one], availableIds: ["sch-1"], error: "load" }));
    expect(screen.getAllByRole("alert")).toHaveLength(1);
    expect(screen.getByRole("alert")).toHaveTextContent("Exam entry could not be verified");
    expect(announcements).not.toHaveBeenCalledWith(expect.anything(), { assertive: true });
  });

  it("one exam: a card to confirm with Ctrl+Enter", async () => {
    seed("confirmExam", { enrollments: [one, later], availableIds: ["sch-1"] });
    const { container } = renderScreen(<ConfirmExamRoute />);
    expect(screen.getByRole("heading", { level: 1, name: testDay.confirm.titleOne })).toBeInTheDocument();
    expect(screen.getByText("BE-301")).toBeInTheDocument();
    expect(screen.queryByRole("radio")).toBeNull();
    ctrl("Enter");
    expect(controller.confirmExam).toHaveBeenCalledWith("sch-1");
    await expectNoAxeViolations(container);
  });

  it("says nothing extra when the exam is simply available, and flags the exceptions", () => {
    const ready = entry("sch-1", { state: "ReadyToStart", canEnterWaitingRoom: true, canStartExam: true, attendanceStatus: "Present", scheduleStatus: "Open" });
    seed("confirmExam", { enrollments: [one], availableIds: ["sch-1"], availabilityStatuses: { "sch-1": ready } });
    renderScreen(<ConfirmExamRoute />);
    expect(screen.queryByText(testDay.confirm.availableNow)).not.toBeInTheDocument();
    cleanup();

    const absent = entry("sch-1", { state: "Absent", attendanceStatus: "Absent", messageCode: "STUDENT_ABSENT" });
    seed("confirmExam", { enrollments: [one], availableIds: ["sch-1"], availabilityStatuses: { "sch-1": absent } });
    renderScreen(<ConfirmExamRoute />);
    expect(screen.getByText(testDay.confirm.absent)).toBeInTheDocument();
  });

  it("several exams: only available choices appear in the radio list", async () => {
    seed("confirmExam", { enrollments: [one, two, later], availableIds: ["sch-1", "sch-2"] });
    const { container } = renderScreen(<ConfirmExamRoute />);
    const group = screen.getByRole("group", { name: testDay.confirm.legend });
    const radios = within(group).getAllByRole("radio");
    expect(radios).toHaveLength(2);
    expect(radios.every(radio => !radio.hasAttribute("disabled"))).toBe(true);
    fireEvent.click(radios[1]);
    ctrl("Enter");
    expect(controller.confirmExam).toHaveBeenCalledWith("sch-2");
    await expectNoAxeViolations(container);
  });

  it("no exam now: names the next exam, Log out is the action", async () => {
    seed("noExam", { enrollments: [later], availableIds: [] });
    const { container } = renderScreen(<ConfirmExamRoute />);
    expect(screen.getByRole("heading", { level: 1, name: testDay.noExam.title })).toBeInTheDocument();
    expect(screen.getByText(/Your next exam: PRO192 Final exam/, { selector: ':not([hidden])' })).toBeInTheDocument();
    ctrl("Enter");
    expect(signOutAll).toHaveBeenCalled();
    await expectNoAxeViolations(container);
  });
});

describe("TD-03 Wait for check-in", () => {
  it("shows MSG11, the action is disabled, no 'choose another' with one exam", async () => {
    seed("waitCheckIn", { enrollments: [one], availableIds: ["sch-1"], enrollment: one });
    const { container } = renderScreen(<WaitCheckInRoute />);
    expect(screen.getByText(testDay.checkIn.msg11, { selector: ':not([hidden])' })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: testDay.checkIn.action })).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByRole("button", { name: testDay.checkIn.action })).toBeDisabled();
    expect(screen.queryByRole("button", { name: testDay.checkIn.chooseAnother })).toBeNull();
    await expectNoAxeViolations(container);
  });

  it("offers 'choose another exam' when there are several", () => {
    seed("waitCheckIn", { enrollments: [one, two], availableIds: ["sch-1", "sch-2"], enrollment: one });
    renderScreen(<WaitCheckInRoute />);
    fireEvent.click(screen.getByRole("button", { name: testDay.checkIn.chooseAnother }));
    expect(controller.chooseAnother).toHaveBeenCalled();
  });

  it("shows the blocked screen for Absent and unknown entry states and announces once per state change", async () => {
    const absentStatus = {
      examScheduleId: "sch-1", enrollmentId: "enr-1", state: "Absent" as const,
      canEnterWaitingRoom: false, canStartExam: false, scheduleStatus: "Published" as const,
      attendanceStatus: "Absent" as const, openedAt: null, attemptId: null,
      serverTime: "2030-10-24T02:05:00+00:00", messageCode: "STUDENT_ABSENT",
      announcementText: "Bạn đã được ghi nhận vắng trong ca thi này.",
    };
    seed("waitCheckIn", { enrollments: [one], availableIds: ["sch-1"], enrollment: one, entryStatus: absentStatus });
    const { container } = renderScreen(<WaitCheckInRoute />);
    const heading = screen.getByRole("heading", { level: 1, name: testDay.checkIn.absentTitle });
    expect(heading).toHaveFocus();
    expect(heading).toHaveAccessibleDescription(expect.stringContaining(testDay.entryMessages.STUDENT_ABSENT));
    expect(heading).not.toHaveAccessibleDescription(expect.stringContaining(absentStatus.announcementText));
    expect(heading).toHaveAccessibleDescription(expect.stringContaining(testDay.checkIn.blockedLead));
    expect(screen.getByRole("button", { name: testDay.checkIn.blockedAction })).toBeDisabled();
    expect(announcements).not.toHaveBeenCalled();
    await expectNoAxeViolations(container);

    // Same state on next poll does not re-announce.
    act(() => seed("waitCheckIn", {
      enrollments: [one], availableIds: ["sch-1"], enrollment: one,
      entryStatus: { ...absentStatus, serverTime: "2030-10-24T02:05:05+00:00" },
    }));
    expect(announcements).not.toHaveBeenCalled();

    // A reworded (Vietnamese) announcement for the same state changes nothing: the English copy follows the code.
    act(() => seed("waitCheckIn", {
      enrollments: [one], availableIds: ["sch-1"], enrollment: one,
      entryStatus: { ...absentStatus, announcementText: "Bạn vắng mặt trong ca thi này." },
    }));
    expect(screen.queryByText("Bạn vắng mặt trong ca thi này.")).toBeNull();
    expect(announcements).not.toHaveBeenCalled();

    // State change to an unrecognised entry state announces once.
    const unknownStatus = {
      ...absentStatus,
      state: "IdentityPending",
      messageCode: "EXAM_IDENTITY_PENDING",
      announcementText: "Vui lòng liên hệ giám thị tại bàn.",
    };
    act(() => seed("waitCheckIn", { enrollments: [one], availableIds: ["sch-1"], enrollment: one, entryStatus: unknownStatus }));
    expect(screen.getByRole("heading", { level: 1, name: testDay.checkIn.blockedTitle })).toBeInTheDocument();
    expect(announcements).toHaveBeenCalledOnce();
    expect(announcements).toHaveBeenCalledWith(`${testDay.entryMessages.blockedUnknown} ${testDay.checkIn.blockedLead}`, { assertive: true });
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
    seed("devices", { enrollment: one });
  });

  it("checks every device on one screen, with one <h1> and the main action in the footer", async () => {
    const { container } = renderScreen(<DevicesRoute ports={fakeDevicePorts(true)} />);
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByText(testDay.checkIn.msg12, { selector: ":not([hidden])" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: deviceCheckStrings.ui.camera.label })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: deviceCheckStrings.ui.speaker.label })).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: /Yes, I hear it/ })).toBeInTheDocument();
    expect(announcements).toHaveBeenCalledWith(expect.stringContaining(testDay.checkIn.msg12), { assertive: false });
    expect(screen.getByRole("button", { name: /No, I don't hear it/ })).toBeInTheDocument();
    await expectNoAxeViolations(container);
  });

  it("disables the footer while camera detection is pending", async () => {
    let finish!: () => void;
    const gate = new Promise<void>((resolve) => { finish = resolve; });
    const ports = fakeDevicePorts(true);
    const list = vi.fn(async () => { await gate; return [{ deviceId: "cam-1", label: "Cam" }]; });
    ports.camera.list = list;
    renderScreen(<DevicesRoute ports={ports} />);
    const checking = screen.getByRole("button", { name: deviceCheckStrings.ui.actions.checking });
    expect(checking).toBeDisabled(); expect(checking).toHaveAttribute("aria-busy", "true");
    fireEvent.click(checking); ctrl("Enter"); expect(list).toHaveBeenCalledOnce();
    await act(async () => { finish(); });
    expect(await screen.findByRole("button", { name: /Yes, I hear it/ })).not.toBeDisabled();
  });

  it("disables the answer while admission is pending and prevents duplicate keyboard submissions", async () => {
    let finish!: () => void;
    controller.devicesDone.mockImplementationOnce(() => new Promise<void>((resolve) => { finish = resolve; }));
    renderScreen(<DevicesRoute ports={fakeDevicePorts(true)} />);
    const heard = await screen.findByRole("button", { name: /Yes, I hear it/ });
    fireEvent.click(heard);
    expect(heard).toBeDisabled(); expect(heard).toHaveAttribute("aria-busy", "true");
    fireEvent.click(heard); ctrl("Enter");
    expect(controller.devicesDone).toHaveBeenCalledOnce();
    await act(async () => { finish(); });
  });

  it("reports the result on the one answer", async () => {
    renderScreen(<DevicesRoute ports={fakeDevicePorts(true)} />);
    await screen.findByRole("button", { name: /Yes, I hear it/ });
    ctrl("Enter");
    await waitFor(() =>
      expect(controller.devicesDone).toHaveBeenCalledWith({ ...devicesOk, cameraDeviceId: "cam-1", cameraProblem: null, gestureVersion: null, microphoneOk: null }),
    );
  });

  it("continues without a camera and reports it", async () => {
    renderScreen(<DevicesRoute ports={fakeDevicePorts(false)} />);
    fireEvent.click(await screen.findByRole("button", { name: /Continue without camera/ }));
    await screen.findByRole("button", { name: /Yes, I hear it/ });
    // AllowWithFlag: the student is told the invigilator will know.
    expect(screen.getByText(deviceCheckStrings.ui.camera.skipped("flag"))).toBeInTheDocument();
    ctrl("Enter");
    await waitFor(() =>
      expect(controller.devicesDone).toHaveBeenCalledWith({
        cameraOk: false,
        gestureAvailable: false,
        audioOk: true,
        cameraDeviceId: null,
        cameraProblem: "no-camera",
        audioOutputDeviceId: "out-1",
        gestures: DEFAULT_GESTURE_SETTINGS,
        // These tests run without a gesture configuration, so the built-in settings (no version) are handed on.
        gestureVersion: null,
        // These fake ports have no microphone, so there was no microphone check.
        microphoneOk: null,
      }),
    );
  });

  it("offers no way on without a camera when the exam requires one (Block)", async () => {
    readCameraRule.mockResolvedValue("required");
    renderScreen(<DevicesRoute ports={fakeDevicePorts(false)} />);
    expect(await screen.findByText(deviceCheckStrings.ui.camera.required)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Continue without camera/ })).not.toBeInTheDocument();
    expect(announcements).toHaveBeenCalledWith(expect.stringContaining(deviceCheckStrings.cameraError("no-camera", "required")), { assertive: true });
    expect(controller.devicesDone).not.toHaveBeenCalled();
  });

  it("offers no way on without a camera until the exam's camera policy is read, and reads it again after a failure", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      readCameraRule.mockRejectedValueOnce(new Error("offline")).mockResolvedValue("optional");
      renderScreen(<DevicesRoute ports={fakeDevicePorts(false)} />);
      expect(await screen.findByText(deviceCheckStrings.ui.camera.required)).toBeInTheDocument();
      await act(async () => { await vi.advanceTimersByTimeAsync(CAMERA_RULE_RETRY_MS); });
      expect(await screen.findByRole("button", { name: /Continue without camera/ })).toBeInTheDocument();
      expect(readCameraRule).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });
});

/** Fake ports with a microphone; `speak()` makes it hear a voice. */
function micDevicePorts() {
  let hear: ((level: number, voiced: boolean) => void) | undefined;
  const ports: Ports = {
    ...fakeDevicePorts(true),
    microphone: {
      list: async () => [{ deviceId: "mic-1", label: "Mic" }],
      listen: async (_deviceId, onLevel) => { hear = onLevel; return () => { hear = undefined; }; },
      stop: () => {},
    },
  };
  return { ports, listening: () => hear !== undefined, speak: () => act(() => { for (let i = 0; i < 3; i++) hear?.(0.8, true); }) };
}

describe("TD-04 Microphone check", () => {
  beforeEach(() => {
    seed("devices", { enrollment: one });
  });

  it("listens for the student's name, then asks about the sound, and reports a working microphone", async () => {
    const { ports, listening, speak } = micDevicePorts();
    const { container } = renderScreen(<DevicesRoute ports={ports} />);
    await waitFor(() => expect(listening()).toBe(true));
    expect(screen.getByText(deviceCheckStrings.ui.mic.listening)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Play test sound/ })).toBeEnabled();
    await expectNoAxeViolations(container);
    speak();
    await screen.findByRole("button", { name: /Yes, I hear it/ });
    expect(screen.getByText(deviceCheckStrings.ui.mic.ok)).toBeInTheDocument();
    ctrl("Enter");
    await waitFor(() => expect(controller.devicesDone).toHaveBeenCalledWith(expect.objectContaining({ microphoneOk: true, audioOutputDeviceId: "out-1" })));
  });

  it("can play the sound without waiting for a voice, and flags the microphone when none was heard", async () => {
    const { ports, listening } = micDevicePorts();
    renderScreen(<DevicesRoute ports={ports} />);
    await waitFor(() => expect(listening()).toBe(true));
    ctrl("Enter"); // Play test sound
    await screen.findByRole("button", { name: /Yes, I hear it/ });
    ctrl("Enter");
    await waitFor(() => expect(controller.devicesDone).toHaveBeenCalledWith(expect.objectContaining({ microphoneOk: false, audioOk: true })));
  });
});

describe("TD-05 Automatic exam entry", () => {
  it("keeps admission context current and announces an urgent connection failure once", () => {
    seed("starting", { enrollment: one });
    renderScreen(<StartExamRoute />);
    announcements.mockClear();
    act(() => seed("startError", { enrollment: one, error: "start" }));
    const heading = screen.getByRole("heading", { name: testDay.start.titleError });
    expect(heading).toHaveAccessibleDescription(testDay.start.errStart);
    expect(announcements).toHaveBeenCalledExactlyOnceWith(testDay.start.errStart, { assertive: true });
  });

  it("says once, politely, that the exam is opening when waiting ends", () => {
    seed("waitOpen", { enrollment: one, deviceResult: devicesOk });
    renderScreen(<StartExamRoute />);
    announcements.mockClear();
    act(() => seed("ready", { enrollment: one, deviceResult: devicesOk }));
    expect(screen.getByRole("heading", { name: testDay.start.titleOpening })).toBeInTheDocument();
    expect(announcements).toHaveBeenCalledExactlyOnceWith(testDay.start.msg30);
    act(() => seed("starting", { enrollment: one, deviceResult: devicesOk }));
    expect(announcements).toHaveBeenCalledTimes(2);
    expect(announcements).toHaveBeenLastCalledWith(testDay.start.msg30);
  });

  it("waits for the lecturer without a countdown or a Start action", async () => {
    seed("waitOpen", { enrollment: one, deviceResult: devicesOk });
    const { container } = renderScreen(<StartExamRoute />);
    expect(screen.getByRole("heading", { name: testDay.start.titleWaiting })).toBeInTheDocument();
    expect(screen.getByText(testDay.start.msg29, { selector: ':not([hidden])' })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: testDay.start.waiting })).toBeDisabled();
    expect(screen.queryByText("Opens in")).not.toBeInTheDocument();
    ctrl("Enter"); expect(controller.retryStart).not.toHaveBeenCalled();
    await expectNoAxeViolations(container);
  });

  it.each(["ready", "starting"] as const)("%s shows automatic opening and cannot be activated", async (step) => {
    seed(step, { enrollment: one, deviceResult: devicesOk });
    const { container } = renderScreen(<StartExamRoute />);
    expect(screen.getByRole("heading", { name: testDay.start.titleOpening })).toBeInTheDocument();
    const button = screen.getByRole("button", { name: testDay.start.starting });
    expect(button).toBeDisabled(); ctrl("Enter"); fireEvent.click(button);
    expect(controller.retryStart).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: /Start exam/ })).not.toBeInTheDocument();
    await expectNoAxeViolations(container);
  });

  it("only offers Retry connection after admission could not be confirmed", () => {
    seed("startError", { enrollment: one, deviceResult: devicesOk, error: "start" });
    renderScreen(<StartExamRoute />);
    expect(screen.getByText(testDay.start.errStart, { selector: ':not([hidden])' })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: new RegExp(testDay.start.retry) })).not.toBeDisabled();
    ctrl("Enter"); expect(controller.retryStart).toHaveBeenCalledOnce();
  });
});

describe("TD-05 Exam rules review before entry", () => {
  it("is the expected way in: calm wording, the review inside the screen and a footer action that leads to it", async () => {
    const onReview = vi.fn();
    seed("startError", { enrollment: one, deviceResult: devicesOk, error: "review" });
    const { container } = renderScreen(<StartExamRoute review={<section aria-label="Rules review"><h2>Exam policy and readiness</h2></section>} onReview={onReview} />);
    expect(screen.getByRole("heading", { level: 1, name: testDay.start.titleReview })).toHaveAccessibleDescription(testDay.start.review);
    expect(screen.queryByText(testDay.start.errStart)).not.toBeInTheDocument();
    expect(screen.queryByText(/You will enter automatically/)).not.toBeInTheDocument();
    // The review sits in the screen's content, before the footer.
    const review = screen.getByRole("region", { name: "Rules review" });
    expect(review.compareDocumentPosition(screen.getByRole("contentinfo")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    ctrl("Enter");
    expect(onReview).toHaveBeenCalledOnce();
    expect(controller.retryStart).not.toHaveBeenCalled();
    await expectNoAxeViolations(container);
  });

  it("is not announced as an urgent failure", () => {
    seed("starting", { enrollment: one, deviceResult: devicesOk });
    renderScreen(<StartExamRoute review={<p>review</p>} onReview={() => {}} />);
    announcements.mockClear();
    act(() => seed("startError", { enrollment: one, deviceResult: devicesOk, error: "review" }));
    expect(announcements).not.toHaveBeenCalledWith(expect.anything(), { assertive: true });
  });

  it("keeps the review out of connection failures, and the lead stops promising automatic entry", () => {
    seed("startError", { enrollment: one, deviceResult: devicesOk, error: "start" });
    renderScreen(<StartExamRoute review={<p>review content</p>} onReview={() => {}} />);
    expect(screen.queryByText("review content")).not.toBeInTheDocument();
    expect(screen.queryByText(/You will enter automatically/)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: new RegExp(testDay.start.retry) })).toBeEnabled();
  });

  it("leaves an unknown subject code out of the exam label", () => {
    seed("waitOpen", { enrollment: schedule("sch-9", { examName: "Final Exam", subjectCode: "Unknown" }), deviceResult: devicesOk });
    renderScreen(<StartExamRoute />);
    expect(screen.getByText(testDay.start.lead("Final Exam"))).toBeInTheDocument();
    expect(screen.queryByText(/Unknown/)).not.toBeInTheDocument();
  });
});

describe("What this exam records (consent)", () => {
  const activityPolicy = { enabled: true, policyVersion: "activity-policy-v1", retentionDays: 30, consentAccepted: false, uploadGraceSeconds: 600,
    maxBatchSize: 100, maxMetadataBytes: 2048, flushIntervalSeconds: 5, flushJitterSeconds: 5, eventTypes: [] };
  const recordingPolicy = { enabled: true, recordingRequired: true, cameraUnavailablePolicy: "AllowWithFlag" as const, policyVersion: "recording-policy-v1",
    retentionDays: 14, consentAccepted: false, uploadGraceSeconds: 600, segmentDurationSeconds: 60, uploadJitterMaxSeconds: 10, maxSegmentSizeBytes: 1 };
  const c = testDay.consent;
  const both = { enrollment: one, deviceResult: devicesOk,
    activity: { status: "required" as const, policy: activityPolicy }, recording: { status: "required" as const, policy: recordingPolicy } };

  it("shows both notices on one screen with one I agree", async () => {
    seed("consent", both);
    const { container } = renderScreen(<ConsentRoute />);
    expect(screen.getByRole("heading", { level: 1, name: c.title })).toBeInTheDocument();
    expect(screen.getByText(c.lead.both, { selector: ":not([hidden])" })).toBeInTheDocument();
    for (const name of [c.activityTitle, c.recordingTitle, c.whoTitle]) expect(screen.getByRole("heading", { level: 2, name })).toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: c.activityTitle })).getAllByRole("listitem")).toHaveLength(c.activity.length);
    expect(within(screen.getByRole("region", { name: c.activityTitle })).getByText(c.kept(30))).toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: c.recordingTitle })).getByText(c.kept(14))).toBeInTheDocument();
    expect(screen.getByText(c.camera.AllowWithFlag)).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: new RegExp(c.agree) })).toHaveLength(1);
    ctrl("Enter");
    expect(controller.acceptConsent).toHaveBeenCalledOnce();
    await expectNoAxeViolations(container);
  });

  it.each([
    ["activity", { recording: { status: "satisfied" as const } }, c.lead.activity, c.activityTitle, c.recordingTitle],
    ["recording", { activity: { status: "satisfied" as const } }, c.lead.recording, c.recordingTitle, c.activityTitle],
  ])("shows only the %s notice when the other needs nothing", (_, over, lead, present, absent) => {
    seed("consent", { ...both, ...over });
    renderScreen(<ConsentRoute />);
    expect(screen.getByText(lead, { selector: ":not([hidden])" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: present })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { level: 2, name: absent })).not.toBeInTheDocument();
  });

  it.each(["Block", "AllowWithFlag", "Allow"] as const)("says what happens when the camera stops under %s", (camera) => {
    seed("consent", { ...both, recording: { status: "required", policy: { ...recordingPolicy, cameraUnavailablePolicy: camera } } });
    renderScreen(<ConsentRoute />);
    expect(within(screen.getByRole("region", { name: c.recordingTitle })).getByText(c.camera[camera])).toBeInTheDocument();
  });

  it("shows nothing to agree to until both notices are read", () => {
    seed("consent", { ...both, recording: { status: "loading" } });
    renderScreen(<ConsentRoute />);
    expect(screen.queryByRole("heading", { level: 2, name: c.activityTitle })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: new RegExp(c.checking) })).toBeDisabled();
    ctrl("Enter");
    expect(controller.acceptConsent).not.toHaveBeenCalled();
  });

  it("keeps the agree button's state in text while saving", () => {
    seed("consent", { ...both, activity: { status: "accepting", policy: activityPolicy } });
    renderScreen(<ConsentRoute />);
    expect(screen.getByRole("button", { name: new RegExp(c.saving) })).toBeDisabled();
    ctrl("Enter");
    expect(controller.acceptConsent).not.toHaveBeenCalled();
  });

  it("says the camera notice changed when it is shown again after a new version", () => {
    seed("consent", { ...both, activity: { status: "satisfied" }, recording: { status: "required", policy: recordingPolicy, changed: true } });
    renderScreen(<ConsentRoute />);
    expect(screen.getByText(c.changed, { selector: ":not([hidden])" })).toBeInTheDocument();
  });

  it("offers Try again after a failed read and announces it urgently", () => {
    seed("consent", { ...both, activity: { status: "loading" } });
    renderScreen(<ConsentRoute />);
    announcements.mockClear();
    act(() => seed("consent", { ...both, activity: { status: "failed", during: "load" } }));
    expect(announcements).toHaveBeenCalledExactlyOnceWith(c.errLoad, { assertive: true });
    ctrl("Enter");
    expect(controller.retryConsent).toHaveBeenCalledOnce();
  });

  it.each(["ACTIVITY_CONSENT_LOCKED", "ACTIVITY_FORBIDDEN", "RECORDING_FORBIDDEN", "RECORDING_NOT_FOUND", "CONSENT_LOCKED", "RECORDING_NOT_ALLOWED"])(
    "sends the student to the invigilator for %s", (code) => {
      const failed = { status: "failed" as const, during: "accept" as const, code };
      seed("consent", { ...both, ...(code.startsWith("ACTIVITY") ? { activity: { ...failed, policy: activityPolicy } } : { recording: { ...failed, policy: recordingPolicy } }) });
      renderScreen(<ConsentRoute />);
      expect(screen.getByText(c.errBlocked[code]!, { selector: ":not([hidden])" })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: new RegExp(testDay.start.seeInvigilator) })).toBeDisabled();
      ctrl("Enter");
      expect(controller.retryConsent).not.toHaveBeenCalled();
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

describe("Update hand gesture settings", () => {
  const configuration = {
    version: 5, isEnabled: true, confidenceThreshold: 0.7, holdDurationMs: 500, cooldownMs: 1000, requireRelease: true,
    bindings: [
      { gestureCode: "OPEN_PALM", actionCode: "NEXT_ITEM", isEnabled: true },
      { gestureCode: "CLOSED_FIST", actionCode: "PREVIOUS_ITEM", isEnabled: false },
    ],
  };
  afterEach(() => { localStorage.clear(); });

  it("asks a computer without settings to install them, lists what is on and updates with Ctrl+Enter", async () => {
    seed("gestureUpdate", { gestureUpdate: configuration });
    const { container } = renderScreen(<GestureUpdateRoute />);
    const heading = screen.getByRole("heading", { level: 1, name: testDay.gestureUpdate.title });
    expect(heading).toHaveFocus();
    expect(heading).toHaveAccessibleDescription(testDay.gestureUpdate.leadFirst);
    expect(screen.getByText("Version 5")).toBeInTheDocument();
    expect(screen.getByText(testDay.gestureUpdate.on)).toBeInTheDocument();
    // Switched-off bindings are not listed.
    const summary = within(screen.getByRole("region", { name: testDay.gestureUpdate.summaryTitle }));
    expect(summary.getAllByRole("listitem").map((item) => item.textContent)).toEqual(["Open palm: Next item"]);
    ctrl("Enter");
    expect(controller.updateGestureSettings).toHaveBeenCalledOnce();
    await expectNoAxeViolations(container);
  });

  it("says the settings changed when an older version is installed, and that gestures are off", () => {
    localStorage.setItem("learnable.gestureConfiguration", JSON.stringify({ ...configuration, version: 4 }));
    seed("gestureUpdate", { gestureUpdate: { ...configuration, isEnabled: false } });
    renderScreen(<GestureUpdateRoute />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveAccessibleDescription(testDay.gestureUpdate.leadChanged);
    expect(screen.getByText(testDay.gestureUpdate.off)).toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: testDay.gestureUpdate.summaryTitle })).queryByRole("list")).toBeNull();
  });
});
