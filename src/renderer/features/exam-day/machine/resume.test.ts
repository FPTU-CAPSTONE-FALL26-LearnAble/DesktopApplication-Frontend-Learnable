import { afterEach, expect, it, vi } from "vitest";
import { createTestDayController } from "./controller";
import { reduce } from "./testDayMachine";
import { initialState, type DeviceResult, type MachineState, type TestDayPorts } from "./types";
import { attempt, devicesOk, entry, schedule } from "./fixtures";
import type { EntryStatus } from "@shared/domain/entry-status";

const ID = "sch-1";
const open = { scheduleStatus: "Open", attendanceStatus: "Present", canEnterWaitingRoom: true, openedAt: "2026-10-25T08:00:00.000Z" } as const;
const inProgress = entry(ID, { ...open, state: "InProgress", attemptId: "sess-1", messageCode: "EXAM_IN_PROGRESS" });
const ready = entry(ID, { ...open, state: "ReadyToStart", canStartExam: true, messageCode: "EXAM_READY_TO_START" });
const submitted = entry(ID, { ...open, state: "Submitted", attemptId: "sess-1", messageCode: "EXAM_SUBMITTED" });

afterEach(() => { vi.useRealTimers(); });

/** A computer that kept `saved` (or nothing) for the schedule, with one or two schedules today. */
function setup(status: EntryStatus, saved: DeviceResult | null, schedules = [schedule(ID)]) {
  vi.useFakeTimers();
  let state: MachineState = initialState;
  const store = new Map<string, DeviceResult>(saved ? [[ID, saved]] : []);
  const protectedAdmission = vi.fn(async () => attempt);
  const statuses: Record<string, EntryStatus> = { [ID]: status };
  const ports: TestDayPorts = {
    protectedAdmission,
    api: { listTodaySchedules: async () => schedules, getScheduleStatus: async id => statuses[id] ?? entry(id) },
    resume: {
      savedDevices: id => store.get(id) ?? null,
      saveDevices: (id, result) => { store.set(id, result); },
      clearDevices: id => { store.delete(id); },
    },
  };
  const controller = createTestDayController({ ports, getState: () => state, dispatch: e => { state = reduce(state, e); } });
  return { controller, store, statuses, protectedAdmission, state: () => state };
}

it("resumes a started attempt straight into the exam with the device check kept on this computer", async () => {
  const t = setup(inProgress, devicesOk);
  try {
    await t.controller.signedIn();
    await vi.advanceTimersByTimeAsync(0);
    expect(t.state().step).toBe("inExam");
    expect(t.protectedAdmission).toHaveBeenCalledOnce();
    expect(t.state().context.deviceResult).toEqual(devicesOk);
  } finally { t.controller.dispose(); }
});

it("chooses the started attempt even when other schedules are listed today", async () => {
  const t = setup(inProgress, devicesOk, [schedule("sch-other"), schedule(ID)]);
  t.statuses["sch-other"] = { ...ready, examScheduleId: "sch-other" };
  try {
    await t.controller.signedIn();
    await vi.advanceTimersByTimeAsync(0);
    expect(t.state().context.enrollment?.scheduleId).toBe(ID);
    expect(t.state().step).toBe("inExam");
  } finally { t.controller.dispose(); }
});

it("checks the devices again before resuming when this computer kept no check (another computer, cleared data)", async () => {
  const t = setup(inProgress, null);
  try {
    await t.controller.signedIn();
    expect(t.state().step).toBe("devices");
    expect(t.state().context.enrollment?.scheduleId).toBe(ID);
    await t.controller.devicesDone(devicesOk);
    await vi.advanceTimersByTimeAsync(0);
    expect(t.state().step).toBe("inExam");
  } finally { t.controller.dispose(); }
});

it("still checks the devices before an attempt that has not started, and keeps that check for a resume", async () => {
  const t = setup(ready, { ...devicesOk, cameraDeviceId: "old-camera" });
  try {
    await t.controller.signedIn();
    expect(t.state().step).toBe("confirmExam");
    await t.controller.confirmExam(ID);
    expect(t.state().step).toBe("devices");
    await t.controller.devicesDone(devicesOk);
    expect(t.store.get(ID)).toEqual(devicesOk);
  } finally { t.controller.dispose(); }
});

it("forgets the kept device check once the exam is over", async () => {
  const t = setup(ready, null);
  t.protectedAdmission.mockRejectedValueOnce(new Error("lost"));
  try {
    await t.controller.signedIn();
    await t.controller.confirmExam(ID);
    await t.controller.devicesDone(devicesOk);
    await vi.advanceTimersByTimeAsync(0);
    expect(t.state().step).toBe("startError");
    expect(t.store.get(ID)).toEqual(devicesOk);
    t.statuses[ID] = submitted;
    await vi.advanceTimersByTimeAsync(5000);
    expect(t.state().step).toBe("ended");
    expect(t.store.has(ID)).toBe(false);
  } finally { t.controller.dispose(); }
});
