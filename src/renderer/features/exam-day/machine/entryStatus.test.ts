import { DEFAULT_GESTURE_SETTINGS } from "@shared/domain/gestures";
import { afterEach, expect, it, vi } from "vitest";
import { getScheduleStatus } from "@/api/testDay";
import { createTestDayController } from "./controller";
import { reduce } from "./testDayMachine";
import { initialState, type MachineState, type TestDayPorts } from "./types";
import type { ExamSchedule } from "@shared/domain/enrollment";

declare const __ENTRY_PROVIDER_CASES__: { cases: { name: string; status: number; response: string }[] };
const cases = __ENTRY_PROVIDER_CASES__.cases;
const result = { cameraOk: true, audioOk: true, gestureAvailable: true, cameraDeviceId: "camera", audioOutputDeviceId: "audio", gestures: DEFAULT_GESTURE_SETTINGS };
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
function setup(name: string, secondId?: string) {
  vi.useFakeTimers();
  const wire = cases.find(c => c.name === name)!;
  const id = JSON.parse(cases[0].response).data.examScheduleId;
  const schedule: ExamSchedule = { scheduleId: id, examName: "Exam", subjectCode: "Unknown", subjectName: "Unknown", room: "Room", seat: "Unknown", durationMinutes: null, scheduleStatus: "Open", shiftStart: "2000-01-01T00:00:00Z", shiftEnd: "2000-01-01T01:00:00Z", checkInOpensAt: "2000-01-01T00:00:00Z" };
  const fetcher = vi.fn().mockImplementation(async (url: string) => {
    const body = JSON.parse(wire.response);
    if (body.data) body.data.examScheduleId = /exam-schedules\/([^/]+)\/entry-status/.exec(url)![1];
    return new Response(JSON.stringify(body), { status: wire.status });
  });
  vi.stubGlobal("fetch", fetcher);
  let state: MachineState = initialState;
  const ports: TestDayPorts = { api: { listTodaySchedules: async () => secondId ? [schedule, { ...schedule, scheduleId: secondId }] : [schedule], getScheduleStatus }, protectedAdmission: vi.fn().mockRejectedValue(new Error("Signed admission required")) };
  const controller = createTestDayController({ ports, getState: () => state, dispatch: e => { state = reduce(state, e); } });
  return { controller, ports, fetcher, id, state: () => state };
}

it.each([
  ["not-checked-in", "waitCheckIn"], ["absent", "waitCheckIn"], ["absent-reversed", "devices"],
  ["waiting-for-open", "devices"], ["ready", "devices"],
  ["in-progress", "devices"], ["submitted", "noExam"], ["checked-out", "noExam"],
  ["cancelled", "noExam"], ["closed", "noExam"], ["draft", "noExam"], ["anonymous", "confirmExam"],
])("maps provider %s into screen %s without granting unsigned entry", async (name, step) => {
  const t = setup(name);
  await t.controller.signedIn(); await t.controller.confirmExam(t.id);
  expect(t.state().step).toBe(step);
  t.controller.dispose();
});

it("keeps polling on the absent screen and moves the student on automatically when the lecturer reverses it", async () => {
  const t = setup("absent");
  await t.controller.signedIn(); await t.controller.confirmExam(t.id);
  expect(t.state().step).toBe("waitCheckIn");
  expect(t.state().context.entryStatus).toMatchObject({ state: "Absent", messageCode: "STUDENT_ABSENT" });

  const reversed = cases.find(c => c.name === "absent-reversed")!;
  t.fetcher.mockImplementation(async () => new Response(reversed.response));
  await vi.advanceTimersByTimeAsync(5000);
  expect(t.state().step).toBe("devices");
  expect(t.state().context.entryStatus?.state).toBe("WaitingForOpen");

  await t.controller.devicesDone(result);
  expect(t.state().step).toBe("waitOpen");
  const ready = cases.find(c => c.name === "ready")!;
  t.fetcher.mockImplementation(async () => new Response(ready.response));
  await vi.advanceTimersByTimeAsync(5000);
  expect(t.ports.protectedAdmission).toHaveBeenCalledOnce();
  t.controller.dispose();
});

it("treats an unrecognised entry state as blocked and polling, gated by the two permission flags", async () => {
  const t = setup("absent");
  const custom = (overrides: Record<string, unknown>) => {
    const body = JSON.parse(cases.find(c => c.name === "absent")!.response);
    body.data = { ...body.data, ...overrides };
    return new Response(JSON.stringify(body), { status: 200 });
  };
  t.fetcher.mockImplementation(async () => custom({ state: "IdentityPending", messageCode: "EXAM_IDENTITY_PENDING", announcementText: "Chờ xác minh danh tính." }));
  await t.controller.signedIn(); await t.controller.confirmExam(t.id);
  expect(t.state().step).toBe("waitCheckIn");
  expect(t.state().context.entryStatus).toMatchObject({ state: "IdentityPending", announcementText: "Chờ xác minh danh tính." });

  t.fetcher.mockImplementation(async () => custom({ state: "WaitingForOpen", canEnterWaitingRoom: false, canStartExam: false }));
  await vi.advanceTimersByTimeAsync(5000);
  expect(t.state().step).toBe("waitCheckIn");

  const reversed = cases.find(c => c.name === "absent-reversed")!;
  t.fetcher.mockImplementation(async () => new Response(reversed.response));
  await vi.advanceTimersByTimeAsync(5000);
  expect(t.state().step).toBe("devices");
  expect(t.ports.protectedAdmission).not.toHaveBeenCalled();
  t.controller.dispose();
});

it("keeps an authoritative retry alive when it crosses the polling deadline", async () => {
  const t = setup("ready");
  await t.controller.signedIn(); await t.controller.confirmExam(t.id); await t.controller.devicesDone(result);
  let complete!: (response: Response) => void;
  t.fetcher.mockImplementation(() => new Promise<Response>(resolve => { complete = resolve; }));
  const retry = t.controller.retryStart();
  await vi.waitFor(() => expect(complete).toBeTypeOf("function"));
  const completeRetry = complete;
  const signal = t.fetcher.mock.calls.at(-1)![1].signal as AbortSignal;
  await vi.advanceTimersByTimeAsync(5000);
  expect(signal.aborted).toBe(false);
  completeRetry(new Response(cases.find(c => c.name === "ready")!.response));
  await retry;
  expect(t.ports.protectedAdmission).toHaveBeenCalledTimes(2);
  expect(t.state().step).toBe("startError");
  t.controller.dispose();
});

it("ignores a previous selection's response after switching to another schedule", async () => {
  const secondId = "22222222-2222-4222-8222-222222222222";
  const t = setup("not-checked-in", secondId);
  await t.controller.signedIn(); await t.controller.confirmExam(t.id);
  let completeOld!: (response: Response) => void;
  t.fetcher.mockImplementationOnce(() => new Promise<Response>(resolve => { completeOld = resolve; }));
  await vi.advanceTimersByTimeAsync(5000);
  expect(completeOld).toBeTypeOf("function");
  t.controller.chooseAnother();
  const current = JSON.parse(cases.find(c => c.name === "waiting-for-open")!.response);
  current.data.examScheduleId = secondId;
  t.fetcher.mockImplementation(async () => new Response(JSON.stringify(current)));
  await t.controller.confirmExam(secondId);
  completeOld(new Response(cases.find(c => c.name === "ready")!.response));
  await vi.advanceTimersByTimeAsync(0);
  expect(t.state().context.entryStatus?.examScheduleId).toBe(secondId);
  expect(t.state().context.entryStatus?.state).toBe("WaitingForOpen");
  expect(t.state().step).toBe("devices");
  t.controller.dispose();
});

it("keeps devices local and waits for the server despite an elapsed scheduled start", async () => {
  const t = setup("waiting-for-open");
  await t.controller.signedIn(); await t.controller.confirmExam(t.id); await t.controller.devicesDone(result);
  expect(t.state().step).toBe("waitOpen");
  expect(t.state().context.entryStatus?.messageCode).toBe("EXAM_WAITING_FOR_OPEN");
  const ready = cases.find(c => c.name === "ready")!;
  t.fetcher.mockImplementation(async () => new Response(ready.response));
  await vi.advanceTimersByTimeAsync(5000);
  expect(t.state().step).toBe("startError");
  expect(t.ports.protectedAdmission).toHaveBeenCalledOnce();
  t.controller.dispose();
});

it("disposes pending status reads without publishing the stale response", async () => {
  const t = setup("ready");
  await t.controller.signedIn();
  let resolve!: (response: Response) => void;
  t.fetcher.mockImplementation(() => new Promise<Response>(r => { resolve = r; }));
  const pending = t.controller.confirmExam(t.id);
  await vi.waitFor(() => expect(resolve).toBeTypeOf("function"));
  t.controller.signOut(); t.controller.dispose();
  resolve(new Response(cases.find(c => c.name === "ready")!.response)); await pending;
  expect(t.state().step).toBe("signIn");
  expect(t.state().context.entryStatus).toBeNull();
});

it("asks main for admission once while it is in flight despite repeated device results, polls and recovery", async () => {
  const t = setup("ready");
  let admit!: (session: unknown) => void;
  vi.mocked(t.ports.protectedAdmission!).mockImplementation(() => new Promise(resolve => { admit = resolve as typeof admit; }));
  await t.controller.signedIn(); await t.controller.confirmExam(t.id);
  const first = t.controller.devicesDone(result);
  const again = t.controller.devicesDone(result);
  await vi.waitFor(() => expect(t.state().step).toBe("starting"));
  const retry = t.controller.retryStart();
  await vi.advanceTimersByTimeAsync(15000);
  expect(t.ports.protectedAdmission).toHaveBeenCalledOnce();
  admit({ attemptId: "attempt-1", examName: "Exam", durationMinutes: 60, endsAt: "2000-01-01T01:00:00Z" });
  await Promise.all([first, again, retry]);
  expect(t.state().step).toBe("inExam");
  expect(t.ports.protectedAdmission).toHaveBeenCalledOnce();
  t.controller.dispose();
});

it("keeps a checked-in student on the blocked screen while the exam service holds entry, then lets them in", async () => {
  const t = setup("ready");
  const held = (overrides: Record<string, unknown> = {}) => {
    const body = JSON.parse(cases.find(c => c.name === "ready")!.response);
    body.data = { ...body.data, state: "Unavailable", canEnterWaitingRoom: false, canStartExam: false, messageCode: "EXAM_ENTRY_CLOSED",
      announcementText: "Hiện không trong thời gian cho phép bắt đầu bài thi.", ...overrides };
    return new Response(JSON.stringify(body), { status: 200 });
  };
  // Opened before the shift starts: listed (not "No exam available") and held on the blocked check-in screen.
  t.fetcher.mockImplementation(async () => held());
  await t.controller.signedIn();
  expect(t.state().step).toBe("confirmExam");
  await t.controller.confirmExam(t.id);
  expect(t.state().step).toBe("waitCheckIn");
  expect(t.state().context.entryStatus).toMatchObject({ state: "Unavailable", messageCode: "EXAM_ENTRY_CLOSED" });

  // The shift starts: the next poll moves the student on by itself.
  const ready = cases.find(c => c.name === "ready")!;
  t.fetcher.mockImplementation(async () => new Response(ready.response));
  await vi.advanceTimersByTimeAsync(5000);
  expect(t.state().step).toBe("devices");
  t.controller.dispose();
});

it.each([
  ["not checked in", { attendanceStatus: "NotCheckedIn" }],
  ["in a closed room", { scheduleStatus: "Closed" }],
])("still ends an unavailable exam for a student %s", async (_name, overrides) => {
  const t = setup("ready");
  const body = JSON.parse(cases.find(c => c.name === "ready")!.response);
  t.fetcher.mockImplementation(async (url: string) => {
    body.data = { ...body.data, state: "Unavailable", canEnterWaitingRoom: false, canStartExam: false, messageCode: "EXAM_UNAVAILABLE",
      examScheduleId: /exam-schedules\/([^/]+)\/entry-status/.exec(url)![1], ...overrides };
    return new Response(JSON.stringify(body), { status: 200 });
  });
  await t.controller.signedIn();
  expect(t.state().step).toBe("noExam");
  t.controller.dispose();
});
