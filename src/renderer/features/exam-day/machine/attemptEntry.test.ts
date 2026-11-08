import { afterEach, expect, it, vi } from "vitest";
import { openScheduleAttempt } from "@/api/attempt";
import { getScheduleStatus } from "@/api/testDay";
import { createTestDayController } from "./controller";
import { reduce } from "./testDayMachine";
import { initialState, type MachineState, type TestDayPorts } from "./types";
import type { ExamSchedule } from "@shared/domain/enrollment";

declare const __ATTEMPT_PROVIDER_CASES__: { cases: { name: string; path: string; status: number; response: string }[] };
const cases = __ATTEMPT_PROVIDER_CASES__.cases;
const devices = { cameraOk: true, audioOk: true, gestureAvailable: true, cameraDeviceId: "camera", audioOutputDeviceId: "audio" };
afterEach(() => { vi.unstubAllGlobals(); });

function setup(entryName = "ready-entry", snapshotName = "created", signed = true) {
  const entry = cases.find(c => c.name === entryName)!;
  const wire = cases.find(c => c.name === snapshotName)!;
  const snapshot = JSON.parse(wire.response).data;
  const schedule: ExamSchedule = { scheduleId: snapshot.examScheduleId, enrollmentId: null, examName: "Exam", subjectCode: "Unknown", subjectName: "Unknown", room: "Room", seat: "Unknown", durationMinutes: null, status: null, scheduleStatus: "Open", shiftStart: "2000-01-01T00:00:00Z", shiftEnd: "2000-01-01T01:00:00Z", checkInOpensAt: "2000-01-01T00:00:00Z" };
  const fetcher = vi.fn(async (url: string) => new Response(url.endsWith("/entry-status") ? entry.response : wire.response));
  vi.stubGlobal("fetch", fetcher);
  let state: MachineState = initialState;
  const admission = vi.fn(() => openScheduleAttempt(snapshot.examScheduleId, { expectedAttemptId: snapshot.attemptId, expectedDeadline: Date.parse(snapshot.deadlineAt) }));
  const ports: TestDayPorts = { protectedAdmission: signed ? admission : undefined,
    api: { getScheduleStatus, listTodaySchedules: async () => [schedule], getEnrollmentStatus: vi.fn(), reportDeviceCheck: vi.fn(), startEnrollment: vi.fn(), isNotStartable: () => false },
    events: { subscribe: vi.fn() }, clock: { now: () => Date.now() } };
  const controller = createTestDayController({ ports, getState: () => state, dispatch: e => { state = reduce(state, e); } });
  return { controller, ports, admission, fetcher, snapshot, state: () => state, id: snapshot.examScheduleId as string };
}

it.each([["ready-entry", "created"], ["resume-entry", "resumed"], ["ready-entry", "finalized"]])("automatically loads the %s snapshot after protected admission", async (entry, snapshot) => {
  const t = setup(entry, snapshot);
  try {
    await t.controller.signedIn(); await t.controller.confirmExam(t.id);
    expect(t.admission).not.toHaveBeenCalled();
    await t.controller.devicesDone(devices);
    expect(t.state().step).toBe("inExam");
    expect(t.state().context.session?.attempt).toEqual(t.snapshot);
    expect(t.state().context.session?.endsAt).toBe(t.snapshot.deadlineAt);
    expect(t.ports.api.startEnrollment).not.toHaveBeenCalled();
    expect(t.fetcher.mock.calls.some(([url]) => url.endsWith(`/exam-attempts/${t.snapshot.attemptId}`))).toBe(true);
  } finally { t.controller.dispose(); }
});

it("cannot exercise ordinary schedule start without protected admission", async () => {
  const t = setup("ready-entry", "created", false);
  try {
    await t.controller.signedIn(); await t.controller.confirmExam(t.id);
    await t.controller.devicesDone(devices);
    expect(t.state().step).toBe("startError");
    expect(t.fetcher.mock.calls.every(([url]) => url.endsWith("/entry-status"))).toBe(true);
  } finally { t.controller.dispose(); }
});

it("keeps uncertain snapshot loading recoverable and retries only the same schedule", async () => {
  const t = setup();
  try {
    await t.controller.signedIn(); await t.controller.confirmExam(t.id);
    t.fetcher.mockRejectedValueOnce(new TypeError("lost read"));
    await t.controller.devicesDone(devices);
    expect(t.state().step).toBe("startError");
    await t.controller.retryStart();
    expect(t.state().step).toBe("inExam");
    expect(t.state().context.session?.sessionId).toBe(t.snapshot.attemptId);
    expect(t.state().context.session?.endsAt).toBe(t.snapshot.deadlineAt);
  } finally { t.controller.dispose(); }
});

it("ignores an attempt snapshot completed after sign-out", async () => {
  const t = setup();
  try {
    await t.controller.signedIn(); await t.controller.confirmExam(t.id);
    let finish!: (response: Response) => void;
    t.fetcher.mockImplementationOnce(() => new Promise<Response>(resolve => { finish = resolve; }));
    const pending = t.controller.devicesDone(devices);
    await vi.waitFor(() => expect(finish).toBeTypeOf("function"));
    t.controller.signOut();
    finish(new Response(cases.find(c => c.name === "created")!.response));
    await pending;
    expect(t.state().step).toBe("signIn");
    expect(t.state().context.session).toBeNull();
  } finally { t.controller.dispose(); }
});
