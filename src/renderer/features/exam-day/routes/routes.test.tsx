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
vi.mock("../runtime", () => ({ testDayController: controller, signOutAll }));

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
const { DevicesRoute } = await import("./DevicesRoute");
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
  it("with Read aloud on, says where each element is, what it is and what it needs", async () => {
    const { a11ySettingsStore, startReadAloud, useReadableText } = await import("@/features/a11y-profile");
    const speak = vi.fn();
    vi.stubGlobal("speechSynthesis", { speak, cancel: vi.fn() });
    vi.stubGlobal("SpeechSynthesisUtterance", class { lang = ""; rate = 1; constructor(public text: string) {} });
    const AppTextStops = () => { useReadableText(document.body); return null; };
    const user = userEvent.setup();
    a11ySettingsStore.setState({ readAloud: true });
    const stop = startReadAloud();
    try {
      renderScreen(<><AppTextStops /><SignInRoute /></>);
      (document.activeElement as HTMLElement).blur();
      speak.mockClear();
      for (let i = 0; i < 16; i += 1) await user.tab();
      const spoken = speak.mock.calls.map(([utterance]) => utterance.text as string);
      const s = testDay.signIn;
      expect(spoken).toEqual(expect.arrayContaining([
        `${testDay.stepsLabel}. ${testDay.stepOf(1, 5)} ${s.title}. Current step`,
        `${s.title}. Heading level 1. ${s.lead}. ${testDay.footer.repeatSpoken}`,
        `${s.introLabel}. ${s.lead}`,
        s.next,
        `${s.formLabel}. ${s.studentCode}. Edit text. Required`,
        `${s.password}. Password field. Required`,
        `${s.showPassword}. Button. Not pressed`,
        `${testDay.footer.label}. ${testDay.footer.repeatSpoken}`,
        `${s.action}. Button. Shortcut Control + Enter`,
      ]));
      // The form's name is said once, on entering it, not again for the password.
      expect(spoken.filter((text) => text.includes(s.formLabel))).toHaveLength(1);

      await user.click(screen.getByRole("button", { name: s.showPassword }));
      expect(speak.mock.lastCall?.[0].text).toBe(`${s.showPassword}. Button. Pressed`);
      // Its visible text is its name in both states (WCAG 2.5.3).
      expect(screen.getByRole("button", { name: s.showPassword })).toHaveTextContent(s.showPassword);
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
    expect(heading).toHaveAccessibleDescription(`${testDay.signIn.lead} ${testDay.footer.repeatSpoken}`);
    // Described by the visible intro paragraph itself, not by a hidden copy of it.
    expect(heading.getAttribute("aria-describedby")).toBe("signin-lead test-day-repeat-hint");
    expect(screen.getAllByText(testDay.signIn.lead)).toHaveLength(1);
    expect(announcements).not.toHaveBeenCalled();
    ctrl("5");
    expect(announcements).toHaveBeenCalledOnce();
  });

  it("has no axe violations and no identity strip", async () => {
    const { container } = renderScreen(<SignInRoute />);
    expect(screen.getByRole("heading", { level: 1, name: testDay.signIn.title })).toBeInTheDocument();
    expect(screen.queryByText(testDay.identity.connected)).toBeNull();
    await expectNoAxeViolations(container);
  });

  it("shows MSG01 for empty fields and does not call the API", async () => {
    renderScreen(<SignInRoute />);
    ctrl("Enter");
    expect(await screen.findByText(testDay.signIn.errRequired(testDay.signIn.studentCode))).toBeInTheDocument();
    expect(login).not.toHaveBeenCalled();
    expect(screen.getByLabelText(testDay.signIn.studentCode)).toHaveFocus();
    expect(announcements).not.toHaveBeenCalled();
  });

  it("wrong password: shows MSG03, keeps the email, clears the password", async () => {
    login.mockRejectedValueOnce(new ApiFailure({ kind: "unauthorized" }));
    renderScreen(<SignInRoute />);
    fireEvent.change(screen.getByLabelText(testDay.signIn.studentCode), { target: { value: "s@fpt.edu.vn" } });
    fireEvent.change(screen.getByLabelText(testDay.signIn.password), { target: { value: "wrong" } });
    screen.getByLabelText(testDay.signIn.password).focus();
    fireEvent.submit(document.getElementById("signin")!);
    expect(await screen.findByText(new RegExp(testDay.signIn.errInvalid))).toBeInTheDocument();
    expect(screen.getByLabelText(testDay.signIn.studentCode)).toHaveValue("s@fpt.edu.vn");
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
    renderScreen(<SignInRoute />);
    fireEvent.change(screen.getByLabelText(testDay.signIn.studentCode), { target: { value: "s@fpt.edu.vn" } });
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
  it("with Read aloud on, every piece of text can be reached and is read", async () => {
    const { a11ySettingsStore, useReadableText } = await import("@/features/a11y-profile");
    const { describeElement } = await import("@/lib/accessibility/describeElement");
    // The app turns text stops on for the whole page (Providers); this does the same for the screen under test.
    const AppTextStops = () => { useReadableText(document.body); return null; };
    seed("confirmExam", { enrollments: [one, later], availableIds: ["sch-1"] });
    renderScreen(<><AppTextStops /><ConfirmExamRoute /></>);
    expect(screen.getByText(testDay.confirm.notYours)).not.toHaveAttribute("tabindex");
    act(() => a11ySettingsStore.setState({ readAloud: true }));
    try {
      const spoken: string[] = [];
      for (let i = 0; i < 30; i += 1) {
        await userEvent.tab();
        spoken.push(describeElement(document.activeElement as HTMLElement));
      }
      expect(spoken).toEqual(expect.arrayContaining([
        "Student Name · SE180291", testDay.identity.connected,
        testDay.confirm.leadOne, `${one.subjectCode}. ${testDay.confirm.examTitle(one.examName, one.subjectName)}`,
        `${testDay.common.room}. ${one.room}`, testDay.confirm.notYours,
      ]));
      expect(spoken.some((text) => text.includes(testDay.common.seat))).toBe(true);
    } finally { act(() => a11ySettingsStore.setState({ readAloud: false })); }
    expect(document.querySelector("[data-read-aloud-stop]")).toBeNull();
  });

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
  it("with Read aloud on, names your details, the opening paragraph, the status and the exam details", async () => {
    const { a11ySettingsStore, startReadAloud, useReadableText } = await import("@/features/a11y-profile");
    const speak = vi.fn();
    vi.stubGlobal("speechSynthesis", { speak, cancel: vi.fn() });
    vi.stubGlobal("SpeechSynthesisUtterance", class { lang = ""; rate = 1; constructor(public text: string) {} });
    const AppTextStops = () => { useReadableText(document.body); return null; };
    const user = userEvent.setup();
    a11ySettingsStore.setState({ readAloud: true });
    const stop = startReadAloud();
    try {
      seed("waitCheckIn", { enrollments: [one], availableIds: ["sch-1"], enrollment: one });
      renderScreen(<><AppTextStops /><WaitCheckInRoute /></>);
      (document.activeElement as HTMLElement).blur();
      speak.mockClear();
      for (let i = 0; i < 20; i += 1) await user.tab();
      const spoken = speak.mock.calls.map(([utterance]) => utterance.text as string);
      const c = testDay.common;
      expect(spoken).toEqual(expect.arrayContaining([
        `${testDay.identity.label}. Student Name · SE180291`,
        `${c.introLabel}. ${testDay.checkIn.lead}`,
        `${c.bannerLabel.info}. ${testDay.checkIn.msg11}`,
        `${c.room}. ${one.room}`,
      ]));
      // The exam details are named by their own title, which is read once, not twice.
      const title = spoken.find((text) => text.includes(one.examName))!;
      expect(title.split(one.examName)).toHaveLength(2);
    } finally {
      stop();
      a11ySettingsStore.setState({ readAloud: false });
      vi.unstubAllGlobals();
    }
  });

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
    expect(heading).toHaveAccessibleDescription(expect.stringContaining(absentStatus.announcementText));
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

    // Reworded announcement for the same state is shown but not spoken again.
    act(() => seed("waitCheckIn", {
      enrollments: [one], availableIds: ["sch-1"], enrollment: one,
      entryStatus: { ...absentStatus, announcementText: "Bạn vắng mặt trong ca thi này." },
    }));
    expect(screen.getByText("Bạn vắng mặt trong ca thi này.")).toBeInTheDocument();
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
    expect(announcements).toHaveBeenCalledWith(`${unknownStatus.announcementText} ${testDay.checkIn.blockedLead}`, { assertive: true });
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

  it("hosts the device check with one <h1> and the main action in the footer", async () => {
    const { container } = renderScreen(<DevicesRoute ports={fakeDevicePorts(true)} />);
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByRole("button", { name: /Start check/ })).toBeInTheDocument();
    await expectNoAxeViolations(container);
  });

  it("disables the footer while camera detection is pending", async () => {
    let finish!: () => void;
    const gate = new Promise<void>((resolve) => { finish = resolve; });
    const ports = fakeDevicePorts(true);
    const list = vi.fn(async () => { await gate; return [{ deviceId: "cam-1", label: "Cam" }]; });
    ports.camera.list = list;
    renderScreen(<DevicesRoute ports={ports} />);
    fireEvent.click(screen.getByRole("button", { name: /Start check/ }));
    const checking = screen.getByRole("button", { name: testDay.devices.actions.camera });
    expect(checking).toBeDisabled(); expect(checking).toHaveAttribute("aria-busy", "true");
    fireEvent.click(checking); ctrl("Enter"); expect(list).toHaveBeenCalledOnce();
    await act(async () => { finish(); });
    expect(await screen.findByRole("button", { name: /^Continue/ })).not.toBeDisabled();
  });

  it("disables Continue while admission is pending and prevents duplicate keyboard submissions", async () => {
    let finish!: () => void;
    controller.devicesDone.mockImplementationOnce(() => new Promise<void>((resolve) => { finish = resolve; }));
    renderScreen(<DevicesRoute ports={fakeDevicePorts(true)} />);
    ctrl("Enter"); await screen.findByRole("button", { name: /^Continue/ });
    ctrl("Enter"); await screen.findByRole("button", { name: /Yes, I hear it/ });
    ctrl("1"); const next = await screen.findByRole("button", { name: /^Continue/ });
    fireEvent.click(next);
    expect(next).toBeDisabled(); expect(next).toHaveAttribute("aria-busy", "true");
    fireEvent.click(next); ctrl("Enter");
    expect(controller.devicesDone).toHaveBeenCalledOnce();
    await act(async () => { finish(); });
  });

  it("reports the result when the check is done", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      renderScreen(<DevicesRoute ports={fakeDevicePorts(true)} />);
      ctrl("Enter"); // intro → camera → cameraOk
      await screen.findByRole("button", { name: /^Continue/ });
      ctrl("Enter"); // → audio
      await screen.findByRole("button", { name: /Yes, I hear it/ });
      ctrl("1"); // heard → done
      await screen.findByRole("button", { name: /^Continue/ });
      ctrl("Enter"); // done → go now
      await waitFor(() =>
        expect(controller.devicesDone).toHaveBeenCalledWith({ ...devicesOk, cameraDeviceId: "cam-1", gestureVersion: null, microphoneOk: null }),
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it("continues without a camera and reports it", async () => {
    renderScreen(<DevicesRoute ports={fakeDevicePorts(false)} />);
    ctrl("Enter");
    fireEvent.click(await screen.findByRole("button", { name: /Continue without camera/ }));
    await screen.findByRole("button", { name: /Yes, I hear it/ });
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
        gestures: DEFAULT_GESTURE_SETTINGS,
        // These tests run without a gesture configuration, so the built-in settings (no version) are handed on.
        gestureVersion: null,
        // These fake ports have no microphone, so there was no microphone check.
        microphoneOk: null,
      }),
    );
  });
});

/** Fake ports with a microphone: each recording is voiced or silent as `voiced` says, in order. */
function micDevicePorts(voiced: boolean[]): Ports {
  const results = [...voiced];
  return {
    ...fakeDevicePorts(true),
    audio: { list: async () => [{ deviceId: "out-1", label: "Speaker" }], playTone: async () => {}, playClip: async () => {}, stop: () => {} },
    microphone: {
      list: async () => [{ deviceId: "mic-1", label: "Mic" }],
      record: async () => ({ clipUrl: "blob:clip", voiced: results.shift() ?? false }),
      stop: () => {},
    },
  };
}

describe("TD-04 Microphone and speaker check", () => {
  beforeEach(() => {
    seed("devices", { enrollment: one });
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  /** Intro → camera → get ready for the speaker test. */
  async function toPrepare(ports: Ports) {
    const view = renderScreen(<DevicesRoute ports={ports} />);
    ctrl("Enter");
    await screen.findByRole("button", { name: /^Continue/ });
    ctrl("Enter");
    await screen.findByRole("button", { name: /Start speaker test/ });
    return view;
  }

  it("gets the student ready, records, plays back and reports a working microphone", async () => {
    const { container } = await toPrepare(micDevicePorts([true]));
    expect(screen.getByRole("list", { name: deviceCheckStrings.ui.mic.stepsLabel })).toBeInTheDocument();
    await expectNoAxeViolations(container);
    ctrl("Enter");
    await act(async () => { await vi.advanceTimersByTimeAsync(7000); });
    await screen.findByRole("heading", { name: deviceCheckStrings.ui.mic.playbackTitle });
    ctrl("1");
    expect(await screen.findByText(`${deviceCheckStrings.ui.done.microphoneResult} · Mic`)).toBeInTheDocument();
    ctrl("Enter");
    await waitFor(() => expect(controller.devicesDone).toHaveBeenCalledWith(expect.objectContaining({ microphoneOk: true, audioOutputDeviceId: "out-1" })));
  });

  it("after a silent recording offers the tone only, and flags the microphone when the tone is heard", async () => {
    await toPrepare(micDevicePorts([false]));
    ctrl("Enter");
    await act(async () => { await vi.advanceTimersByTimeAsync(7000); });
    await screen.findByRole("heading", { name: deviceCheckStrings.ui.mic.noVoiceTitle });
    expect(screen.getByRole("button", { name: /Record again/ })).toBeEnabled();
    ctrl("3");
    expect(await screen.findByText(deviceCheckStrings.ui.mic.toneFallback)).toBeInTheDocument();
    ctrl("1");
    expect(await screen.findByText(deviceCheckStrings.ui.done.microphoneFlagged)).toBeInTheDocument();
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
    expect(heading).toHaveAccessibleDescription(`${testDay.start.errStart} ${testDay.footer.repeatSpoken}`);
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
    expect(screen.getByRole("heading", { level: 1, name: testDay.start.titleReview })).toHaveAccessibleDescription(`${testDay.start.review} ${testDay.footer.repeatSpoken}`);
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
    expect(heading).toHaveAccessibleDescription(`${testDay.gestureUpdate.leadFirst} ${testDay.footer.repeatSpoken}`);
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
    expect(screen.getByRole("heading", { level: 1 })).toHaveAccessibleDescription(`${testDay.gestureUpdate.leadChanged} ${testDay.footer.repeatSpoken}`);
    expect(screen.getByText(testDay.gestureUpdate.off)).toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: testDay.gestureUpdate.summaryTitle })).queryByRole("list")).toBeNull();
  });
});
