import { afterEach, expect, it, vi } from "vitest";
import type { EntryStatus } from "@shared/domain/entry-status";
import { createCheckOutWatcher } from "./checkOut";
import { reduce, waitingForCheckOut } from "./testDayMachine";
import { initialState, type MachineState } from "./types";
import { entry, schedule } from "./fixtures";

afterEach(() => { vi.useRealTimers(); });

const ID = "sch-1";
const choice = schedule(ID);
const submitted = entry(ID, { state: "Submitted", attendanceStatus: "Present", messageCode: "EXAM_SUBMITTED" });
const checkedOut = entry(ID, { state: "CheckedOut", attendanceStatus: "CheckedOut", messageCode: "EXAM_CHECKED_OUT" });
const inExam: MachineState = { step: "inExam", context: { ...initialState.context, enrollment: choice, entryStatus: entry(ID, { state: "InProgress" }) } };
const endedSubmitted: MachineState = { step: "ended", context: { ...initialState.context, enrollment: choice, entryStatus: submitted, endedReason: "submitted" } };

it("keeps the receipt on screen while recording the lecturer's check-out", () => {
  const waiting = reduce(inExam, { type: "CHECK_OUT_STATUS_LOADED", status: submitted });
  expect(waiting.step).toBe("inExam");
  expect(waitingForCheckOut(waiting)).toBe(true);
  const done = reduce(waiting, { type: "CHECK_OUT_STATUS_LOADED", status: checkedOut });
  expect(done.step).toBe("inExam");
  expect(done.context.entryStatus?.state).toBe("CheckedOut");
  expect(waitingForCheckOut(done)).toBe(false);
});

it("moves the submitted ended screen to checked out", () => {
  expect(reduce(endedSubmitted, { type: "CHECK_OUT_STATUS_LOADED", status: submitted }).context.endedReason).toBe("submitted");
  const done = reduce(endedSubmitted, { type: "CHECK_OUT_STATUS_LOADED", status: checkedOut });
  expect(done).toMatchObject({ step: "ended", context: { endedReason: "checkedOut" } });
});

it("ignores check-out reads for another schedule or outside the wait", () => {
  expect(reduce(inExam, { type: "CHECK_OUT_STATUS_LOADED", status: entry("other", { state: "CheckedOut" }) })).toBe(inExam);
  const confirm: MachineState = { ...inExam, step: "confirmExam" };
  expect(reduce(confirm, { type: "CHECK_OUT_STATUS_LOADED", status: checkedOut })).toBe(confirm);
  const shiftEnded: MachineState = { step: "ended", context: { ...endedSubmitted.context, endedReason: "shiftEnded" } };
  expect(waitingForCheckOut(shiftEnded)).toBe(false);
});

function setup(start: MachineState, replies: (EntryStatus | Error)[]) {
  vi.useFakeTimers();
  let state = start;
  const getScheduleStatus = vi.fn(async () => {
    const reply = replies.length > 1 ? replies.shift()! : replies[0];
    if (reply instanceof Error) throw reply;
    return reply;
  });
  const watcher = createCheckOutWatcher({
    ports: { api: { listTodaySchedules: async () => [], getScheduleStatus } },
    dispatch: event => { state = reduce(state, event); },
    getState: () => state,
  });
  return { watcher, getScheduleStatus, state: () => state, signOut: () => { state = reduce(state, { type: "SIGNED_OUT" }); } };
}

it("polls every 5 s through failures until the lecturer checks the student out, then stops", async () => {
  const t = setup(inExam, [submitted, new Error("offline"), checkedOut]);
  t.watcher.watch();
  await vi.advanceTimersByTimeAsync(0);
  expect(t.getScheduleStatus).toHaveBeenCalledTimes(1);
  expect(t.getScheduleStatus).toHaveBeenLastCalledWith(ID, undefined, expect.any(AbortSignal));
  await vi.advanceTimersByTimeAsync(5000);
  expect(t.getScheduleStatus).toHaveBeenCalledTimes(2);
  await vi.advanceTimersByTimeAsync(5000);
  expect(t.state().context.entryStatus?.state).toBe("CheckedOut");
  await vi.advanceTimersByTimeAsync(20000);
  expect(t.getScheduleStatus).toHaveBeenCalledTimes(3);
});

it("stops when the screen stops it or the student signs out", async () => {
  const stopped = setup(inExam, [submitted]);
  const stop = stopped.watcher.watch();
  await vi.advanceTimersByTimeAsync(0);
  stop();
  await vi.advanceTimersByTimeAsync(20000);
  expect(stopped.getScheduleStatus).toHaveBeenCalledTimes(1);

  const signedOut = setup(endedSubmitted, [submitted]);
  signedOut.watcher.watch();
  await vi.advanceTimersByTimeAsync(0);
  signedOut.signOut();
  await vi.advanceTimersByTimeAsync(20000);
  expect(signedOut.getScheduleStatus).toHaveBeenCalledTimes(1);
});

it("checks once on request", async () => {
  const t = setup(endedSubmitted, [checkedOut]);
  await t.watcher.checkNow();
  expect(t.state().context.endedReason).toBe("checkedOut");
});
