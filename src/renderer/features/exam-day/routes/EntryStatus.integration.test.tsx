import { DEFAULT_GESTURE_SETTINGS } from "@shared/domain/gestures";
import { afterEach, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { getScheduleStatus } from "@/api/testDay";
import { entryStatusSchema } from "@shared/contracts/entry-status";
import { testDayStore, useTestDayState } from "../store/testDayStore";
import { createTestDayController } from "../machine/controller";
import { initialContext, initialState } from "../machine/types";
import { reduce } from "../machine/testDayMachine";
import { EndedRoute } from "./EndedRoute";
import { WaitCheckInRoute } from "./WaitCheckInRoute";
import { StartExamRoute } from "./StartExamRoute";
import { expectedPath } from "../guard";
import { entryMessage } from "../entryMessage";
import { testDay } from "@/strings";

const calls = vi.hoisted(() => ({ announce: vi.fn(), retryLoad: vi.fn(), chooseAnother: vi.fn() }));
vi.mock("@/shared/a11y/announcer", () => ({ announce: calls.announce }));
const checkOut = vi.hoisted(() => ({ watch: vi.fn(() => () => {}), checkNow: vi.fn(async () => {}) }));
vi.mock("../runtime", () => ({ testDayController: calls, signOutAll: vi.fn(), checkOutWatcher: checkOut }));
declare const __ENTRY_PROVIDER_CASES__: { cases: { name: string; status: number; response: string }[] };
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); vi.clearAllMocks(); testDayStore.setState({ state: initialState }); });

it.each([
  ["not-checked-in", "/cho-diem-danh"], ["absent", "/cho-diem-danh"],
  ["absent-reversed", "/bat-dau-thi"], ["waiting-for-open", "/bat-dau-thi"],
  ["submitted", "/ca-thi-ket-thuc"], ["checked-out", "/ca-thi-ket-thuc"],
  ["cancelled", "/ca-thi-ket-thuc"], ["closed", "/ca-thi-ket-thuc"],
])("shows and announces the provider decision for %s at its guarded screen", (name, path) => {
  const wire = __ENTRY_PROVIDER_CASES__.cases.find(c => c.name === name)!;
  const status = entryStatusSchema.parse(JSON.parse(wire.response).data);
  const state = reduce({ step: "loading", context: { ...initialContext,
    enrollment: { scheduleId: status.examScheduleId, examName: "Exam", subjectCode: "Unknown", subjectName: "Unknown", room: "Room", seat: "Unknown", durationMinutes: null, scheduleStatus: "Open", shiftStart: status.serverTime, shiftEnd: status.serverTime, checkInOpensAt: status.serverTime },
    deviceResult: { cameraOk: true, audioOk: true, gestureAvailable: true, cameraDeviceId: null, audioOutputDeviceId: null, gestures: DEFAULT_GESTURE_SETTINGS },
    // Devices checked and nothing left to accept: this maps the entry decision alone (consent has its own tests).
    activity: { status: "satisfied" },
    recording: { status: "satisfied" },
  } }, { type: "ENTRY_STATUS_LOADED", status });
  testDayStore.setState({ state });
  expect(expectedPath(state)).toBe(path);
  render(<MemoryRouter>{state.step === "ended" ? <EndedRoute /> : state.step === "waitCheckIn" ? <WaitCheckInRoute /> : <StartExamRoute />}</MemoryRouter>);
  // The exam service's Vietnamese announcement is replaced by English copy chosen by its message code. Where that copy
  // would only repeat the heading (waiting to open, checked out), the screen's own words are shown instead.
  const ordinaryStart = state.step === "waitOpen" || state.step === "ready";
  const english = ordinaryStart ? (state.step === "ready" ? testDay.start.msg30 : testDay.start.msg29)
    : state.step === "ended" && state.context.endedReason === "checkedOut" ? testDay.ended.checkedOutLead
    : entryMessage(status, status.serverTime)!;
  expect(english).toBeTruthy();
  expect(screen.getAllByText(english).some(element => !element.hidden)).toBe(true);
  expect(screen.queryByText(status.announcementText)).toBeNull();
  expect(screen.getByRole("heading", { level: 1 })).toHaveAccessibleDescription(expect.stringContaining(english));
  // Submitted: only the lecturer can check the student out, so the screen waits for it instead of offering to log out.
  if (name === "submitted") {
    expect(screen.getByRole("button", { name: "Check again" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Log out" })).not.toBeInTheDocument();
    expect(checkOut.watch).toHaveBeenCalled();
  }
  if (name === "checked-out") {
    expect(screen.getByRole("button", { name: "Log out" })).toBeInTheDocument();
    expect(checkOut.watch).not.toHaveBeenCalled();
  }
  if (name === "absent") {
    expect(screen.getByRole("heading", { level: 1, name: "You are recorded as absent" })).toHaveAccessibleDescription(expect.stringContaining("contact the invigilator"));
    expect(screen.getByText(/contact the invigilator/i, { selector: ":not([hidden])" })).toBeInTheDocument();
  }
});

it("speaks absent and unknown entry states once per state change, keeps polling, and moves on automatically when reversed", async () => {
  vi.useFakeTimers();
  const wire = (name: string) => __ENTRY_PROVIDER_CASES__.cases.find(c => c.name === name)!;
  const absentData = JSON.parse(wire("absent").response).data;
  const id = absentData.examScheduleId as string;
  const schedule = { scheduleId: id, examName: "Exam", subjectCode: "SE101", subjectName: "Software", room: "R1", seat: "A1", durationMinutes: 60, scheduleStatus: "Open" as const, shiftStart: absentData.serverTime, shiftEnd: absentData.serverTime, checkInOpensAt: absentData.serverTime };

  const responseWith = (name: string, overrides: Record<string, unknown> = {}) => {
    const body = JSON.parse(wire(name).response);
    body.data = { ...body.data, ...overrides };
    return new Response(JSON.stringify(body), { status: 200 });
  };

  let currentResponse = () => responseWith("absent");
  vi.stubGlobal("fetch", vi.fn(async () => currentResponse()));

  const controller = createTestDayController({
    ports: { api: { listTodaySchedules: async () => [schedule], getScheduleStatus } },
    getState: () => testDayStore.getState().state,
    dispatch: event => testDayStore.getState().dispatch(event),
  });

  function ActiveScreen() {
    const step = useTestDayState(s => s.step);
    return step === "waitCheckIn" ? <WaitCheckInRoute /> : <StartExamRoute />;
  }

  await act(async () => {
    await controller.signedIn();
    await controller.confirmExam(id);
  });
  render(<MemoryRouter><ActiveScreen /></MemoryRouter>);

  const absentHeading = screen.getByRole("heading", { level: 1, name: "You are recorded as absent" });
  expect(absentHeading).toHaveAccessibleDescription(expect.stringContaining(testDay.entryMessages.STUDENT_ABSENT));
  expect(absentHeading).toHaveAccessibleDescription(expect.stringContaining("contact the invigilator"));
  expect(calls.announce).not.toHaveBeenCalled();

  // Polling the same absent state (even with a newer serverTime) does not re-announce.
  currentResponse = () => responseWith("absent", { serverTime: "2030-10-24T02:05:05+00:00" });
  await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
  expect(calls.announce).not.toHaveBeenCalled();

  // Changing to an unrecognised entry state announces once and stays blocked and polling.
  const unknownAnnouncement = "Vui lòng liên hệ giám thị để kiểm tra thẻ sinh viên.";
  currentResponse = () => responseWith("absent", {
    state: "IdentityPending",
    messageCode: "EXAM_IDENTITY_PENDING",
    announcementText: unknownAnnouncement,
    serverTime: "2030-10-24T02:05:10+00:00",
  });
  await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
  expect(expectedPath(testDayStore.getState().state)).toBe("/cho-diem-danh");
  expect(screen.getByRole("heading", { level: 1, name: "You cannot enter the exam yet" })).toBeInTheDocument();
  expect(screen.getAllByText(testDay.entryMessages.blockedUnknown).some(el => !el.hidden)).toBe(true);
  expect(screen.queryByText(unknownAnnouncement)).toBeNull();
  expect(calls.announce).toHaveBeenCalledTimes(1);
  expect(calls.announce).toHaveBeenLastCalledWith(expect.stringContaining(testDay.entryMessages.blockedUnknown), { assertive: true });
  expect(calls.announce).toHaveBeenLastCalledWith(expect.stringContaining("contact the invigilator"), { assertive: true });

  // Polling the same unrecognised state again does not re-announce.
  currentResponse = () => responseWith("absent", {
    state: "IdentityPending",
    messageCode: "EXAM_IDENTITY_PENDING",
    announcementText: unknownAnnouncement,
    serverTime: "2030-10-24T02:05:15+00:00",
  });
  await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
  expect(calls.announce).toHaveBeenCalledTimes(1);

  // When the lecturer reverses it to checked-in, the student moves on automatically without restarting.
  currentResponse = () => responseWith("absent-reversed");
  await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
  expect(testDayStore.getState().state.step).toBe("devices");
  expect(expectedPath(testDayStore.getState().state)).toBe("/kiem-tra-thiet-bi");
  controller.dispose();
});
