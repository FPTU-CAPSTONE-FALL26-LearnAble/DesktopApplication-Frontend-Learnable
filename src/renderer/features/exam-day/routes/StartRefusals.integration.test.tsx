import { DEFAULT_GESTURE_SETTINGS } from "@shared/domain/gestures";
import { afterEach, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { getScheduleStatus } from "@/api/testDay";
import { admitSchedule } from "@/api/admission";
import type { LockdownApi, LockdownState } from "@shared/contracts/lockdown";
import { testDayStore } from "../store/testDayStore";
import { createTestDayController } from "../machine/controller";
import { initialState } from "../machine/types";
import { reduce } from "../machine/testDayMachine";
import { StartExamRoute } from "./StartExamRoute";
import { testDay } from "@/strings";

const calls = vi.hoisted(() => ({ announce: vi.fn(), retryStart: vi.fn() }));
// The brief "opening" step before a refusal is said politely; only the assertive refusal is counted here.
const urgentCalls = () => calls.announce.mock.calls.filter(([, options]) => options?.assertive);
vi.mock("@/shared/a11y/announcer", () => ({ announce: calls.announce }));
vi.mock("../runtime", () => ({ testDayController: calls, signOutAll: vi.fn() }));
declare const __ATTEMPT_PROVIDER_CASES__: { cases: { name: string; status: number; response: string }[] };
const wire = (name: string) => __ATTEMPT_PROVIDER_CASES__.cases.find(c => c.name === name)!;
const devices = { cameraOk: true, audioOk: true, gestureAvailable: true, cameraDeviceId: null, audioOutputDeviceId: null, gestures: DEFAULT_GESTURE_SETTINGS };
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); vi.clearAllMocks(); testDayStore.setState({ state: initialState }); });

/**
 * Main's admission source turns each recorded refusal into a typed release (its own tests replay the same cases through
 * main's fetch port); here main is the lockdown bridge that releases with that refusal, exactly as for a failed admission.
 */
function released(code: string): LockdownApi {
  const state = { phase: "Released", reason: `start-refused:${code}`, admission: null, canAnswer: false } as unknown as LockdownState;
  return { requestEntry: vi.fn(async () => ({ ok: true as const, state })) } as unknown as LockdownApi;
}

async function refuse(name: string, entry = wire("ready-entry").response) {
  const code: string = JSON.parse(wire(name).response).errors[0];
  const data = JSON.parse(entry).data;
  const id = data.examScheduleId as string;
  vi.stubGlobal("fetch", vi.fn(async () => new Response(entry)));
  const schedule = { scheduleId: id, examName: "Exam", subjectCode: "SE101", subjectName: "Software", room: "R1", seat: "A1", durationMinutes: 60, scheduleStatus: "Open" as const, shiftStart: data.serverTime, shiftEnd: data.serverTime, checkInOpensAt: data.serverTime };
  const api = released(code);
  const controller = createTestDayController({
    ports: { protectedAdmission: async scheduleId => admitSchedule("preflight", scheduleId, api) as never, api: { getScheduleStatus, listTodaySchedules: async () => [schedule] } },
    getState: () => testDayStore.getState().state,
    dispatch: event => testDayStore.setState({ state: reduce(testDayStore.getState().state, event) }),
  });
  await controller.signedIn(); await controller.confirmExam(id);
  render(<MemoryRouter><StartExamRoute /></MemoryRouter>);
  calls.announce.mockClear();
  await act(() => controller.devicesDone(devices));
  return { controller, api, code };
}

it.each([
  ["start-refused-CHECK_IN_REQUIRED", testDay.start.refused.CHECK_IN_REQUIRED],
  ["start-refused-CAMERA_REQUIRED_UNAVAILABLE", testDay.start.refused.CAMERA_REQUIRED_UNAVAILABLE],
  ["start-refused-ENTRY_WINDOW_CLOSED", testDay.start.refused.ENTRY_WINDOW_CLOSED],
  ["start-refused-EXAM_UNAVAILABLE", testDay.start.refused.EXAM_UNAVAILABLE],
  // No recording policy to ask for (consent on file, or none offered), yet the start is refused: shown, not looped.
  ["start-refused-RECORDING_CONSENT_REQUIRED", testDay.start.refused.RECORDING_CONSENT_REQUIRED],
])("tells the student to see the invigilator for a recorded %s refusal, once", async (name, message) => {
  const { controller } = await refuse(name);
  try {
    expect(testDayStore.getState().state.step).toBe("startError");
    expect(screen.getByRole("heading", { level: 1, name: testDay.start.titleInvigilator })).toBeInTheDocument();
    expect(screen.getByText(message, { selector: ":not([hidden])" })).toBeInTheDocument();
    expect(urgentCalls()).toEqual([[message, { assertive: true }]]);
    expect(message).not.toBe(testDay.start.errStart);
    const retry = name.endsWith("ENTRY_WINDOW_CLOSED") ? testDay.start.seeInvigilator : testDay.start.retryRefused;
    expect(screen.getByRole("button", { name: new RegExp(retry) })).toHaveProperty("disabled", name.endsWith("ENTRY_WINDOW_CLOSED"));
  } finally { controller.dispose(); }
});

it.each([
  ["start-refused-PAPER_UNAVAILABLE", testDay.start.refused.PAPER_UNAVAILABLE],
  ["start-refused-TIMING_CONFIGURATION_CONFLICT", testDay.start.refused.TIMING_CONFIGURATION_CONFLICT],
  ["start-refused-INVALID_RECORDING_POLICY", testDay.start.refused.INVALID_RECORDING_POLICY],
])("tells the student the exam itself is misconfigured for a recorded %s refusal, once", async (name, message) => {
  const { controller } = await refuse(name);
  try {
    expect(testDayStore.getState().state.step).toBe("startError");
    expect(screen.getByRole("heading", { level: 1, name: testDay.start.titleExamProblem })).toBeInTheDocument();
    expect(screen.getByText(message, { selector: ":not([hidden])" })).toBeInTheDocument();
    expect(urgentCalls()).toEqual([[message, { assertive: true }]]);
    expect(screen.getByRole("button", { name: new RegExp(testDay.start.seeInvigilator) })).toBeDisabled();
  } finally { controller.dispose(); }
});

it("returns the student to the polling waiting screen for a recorded not-open refusal and announces it once", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  // The entry status said ready before the room had an opening time; the start route refused it as not open.
  const entry = JSON.parse(wire("ready-entry").response);
  entry.data.openedAt = null;
  const { controller, api } = await refuse("start-refused-EXAM_NOT_OPEN", JSON.stringify(entry));
  try {
    expect(testDayStore.getState().state.step).toBe("waitOpen");
    expect(screen.getByRole("heading", { level: 1, name: testDay.start.titleWaiting })).toBeInTheDocument();
    expect(screen.getByText(testDay.start.refused.EXAM_NOT_OPEN, { selector: ":not([hidden])" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: testDay.start.waiting })).toBeDisabled();
    // Polling continues without starting again or repeating the announcement until the exam is opened.
    const spokenBeforePolls = calls.announce.mock.calls.length;
    await act(() => vi.advanceTimersByTimeAsync(5_000));
    await act(() => vi.advanceTimersByTimeAsync(5_000));
    expect(testDayStore.getState().state.step).toBe("waitOpen");
    expect(api.requestEntry).toHaveBeenCalledOnce();
    expect(urgentCalls()).toEqual([[testDay.start.refused.EXAM_NOT_OPEN, { assertive: true }]]);
    expect(calls.announce).toHaveBeenCalledTimes(spokenBeforePolls);
  } finally { controller.dispose(); }
});

it("still reports an unconfirmed admission as the exam service being unreachable", async () => {
  const state = { phase: "Released", reason: "admission-unconfirmed-reconcile-required", admission: null, canAnswer: false } as unknown as LockdownState;
  const api = { requestEntry: vi.fn(async () => ({ ok: true as const, state })) } as unknown as LockdownApi;
  await expect(admitSchedule("preflight", "schedule", api)).rejects.not.toHaveProperty("refusal");
  testDayStore.setState({ state: { step: "starting", context: { ...initialState.context, enrollment: null } } });
  render(<MemoryRouter><StartExamRoute /></MemoryRouter>);
  act(() => testDayStore.setState({ state: reduce(testDayStore.getState().state, { type: "START_FAILED" }) }));
  expect(screen.getByRole("heading", { level: 1, name: testDay.start.titleError })).toHaveAccessibleDescription(`${testDay.start.errStart} ${testDay.footer.repeatSpoken}`);
  expect(testDay.start.errStart).toMatch(/may be unreachable/);
});
