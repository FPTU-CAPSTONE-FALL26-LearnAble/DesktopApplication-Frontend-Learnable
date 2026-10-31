import { describe, expect, it } from "vitest";
import { isAvailableNow, reduce } from "./testDayMachine";
import { initialState, type Event, type MachineState } from "./types";
import { NOW, devicesOk, enrollment, later, session, status } from "./fixtures";

const run = (events: Event[], from: MachineState = initialState) => events.reduce(reduce, from);

/** Đã đăng nhập, có 1 ca, đã xác nhận, trạng thái `s`. */
function confirmed(s = status(), list = [enrollment("enr-1")]) {
  return run([
    { type: "SIGNED_IN" },
    { type: "ENROLLMENTS_LOADED", enrollments: list, now: NOW },
    { type: "EXAM_CONFIRMED", enrollmentId: "enr-1" },
    { type: "STATUS_LOADED", status: s },
  ]);
}

describe("loading today's enrolments", () => {
  it("one available exam → confirm exam", () => {
    const state = run([
      { type: "SIGNED_IN" },
      { type: "ENROLLMENTS_LOADED", enrollments: [enrollment("enr-1"), later], now: NOW },
    ]);
    expect(state.step).toBe("confirmExam");
    expect(state.context.availableIds).toEqual(["enr-1"]);
    expect(state.context.enrollments).toHaveLength(2);
  });

  it("nothing available now → no exam", () => {
    const state = run([
      { type: "SIGNED_IN" },
      { type: "ENROLLMENTS_LOADED", enrollments: [later], now: NOW },
    ]);
    expect(state.step).toBe("noExam");
  });

  it("an exam in progress is picked for resuming (UC-18)", () => {
    const state = run([
      { type: "SIGNED_IN" },
      {
        type: "ENROLLMENTS_LOADED",
        enrollments: [enrollment("enr-1", { status: "inProgress" })],
        now: NOW,
      },
    ]);
    expect(state.step).toBe("loading");
    expect(state.context.enrollment?.enrollmentId).toBe("enr-1");
  });

  it("a load failure stays on loading with an error", () => {
    const state = run([{ type: "SIGNED_IN" }, { type: "LOAD_FAILED" }]);
    expect(state).toMatchObject({ step: "loading", context: { error: "load" } });
  });

  it("finished or cancelled exams are never available", () => {
    expect(isAvailableNow(enrollment("a", { status: "submitted" }), NOW)).toBe(false);
    expect(isAvailableNow(enrollment("a", { status: "cancelled" }), NOW)).toBe(false);
    expect(isAvailableNow(enrollment("a"), NOW)).toBe(true);
  });
});

describe("confirming an exam", () => {
  it("ignores an exam that is not available", () => {
    const state = run([
      { type: "SIGNED_IN" },
      { type: "ENROLLMENTS_LOADED", enrollments: [enrollment("enr-1"), later], now: NOW },
      { type: "EXAM_CONFIRMED", enrollmentId: later.enrollmentId },
    ]);
    expect(state.step).toBe("confirmExam");
  });

  it.each([
    [status(), "waitCheckIn"],
    [status({ status: "checkedIn" }), "devices"],
    // Device check always runs again in this session, even if the server has it.
    [status({ status: "devicesChecked", examOpen: true }), "devices"],
    [status({ status: "inProgress", sessionId: "sess-9" }), "inExam"],
    [status({ shiftEnded: true }), "ended"],
    [status({ status: "cancelled" }), "ended"],
    [status({ status: "submitted" }), "ended"],
  ] as const)("status %o → %s", (s, step) => {
    expect(confirmed(s).step).toBe(step);
  });

  it("keeps the running session id when resuming", () => {
    expect(confirmed(status({ status: "inProgress", sessionId: "sess-9" })).context.sessionId).toBe(
      "sess-9",
    );
  });
});

describe("happy path", () => {
  it("check-in → devices → wait for opening → ready → starting → exam", () => {
    let state = confirmed();
    state = reduce(state, { type: "CHECKED_IN" });
    expect(state.step).toBe("devices");
    state = reduce(state, { type: "DEVICES_DONE", result: devicesOk, flagged: false });
    expect(state.step).toBe("waitOpen");
    expect(state.context.status?.status).toBe("devicesChecked");
    state = reduce(state, { type: "EXAM_OPENED" });
    expect(state.step).toBe("ready");
    state = reduce(state, { type: "START_REQUESTED" });
    expect(state.step).toBe("starting");
    state = reduce(state, { type: "START_OK", session });
    expect(state).toMatchObject({ step: "inExam", context: { session, sessionId: "sess-1" } });
  });

  it("goes straight to ready when the exam opened during the device check", () => {
    let state = reduce(confirmed(), { type: "CHECKED_IN" });
    state = reduce(state, { type: "EXAM_OPENED" });
    expect(state.step).toBe("devices");
    expect(state.context.status?.examOpen).toBe(true);
    state = reduce(state, { type: "DEVICES_DONE", result: devicesOk, flagged: false });
    expect(state.step).toBe("ready");
  });

  it("records a flagged session (no camera)", () => {
    const state = run(
      [
        { type: "CHECKED_IN" },
        {
          type: "DEVICES_DONE",
          result: { ...devicesOk, cameraOk: false, cameraDeviceId: null },
          flagged: true,
        },
      ],
      confirmed(),
    );
    expect(state.context.flagged).toBe(true);
  });
});

describe("no skipping (BR-11)", () => {
  it("Start does nothing before the exam opens", () => {
    const state = run(
      [
        { type: "CHECKED_IN" },
        { type: "DEVICES_DONE", result: devicesOk, flagged: false },
        { type: "START_REQUESTED" },
      ],
      confirmed(),
    );
    expect(state.step).toBe("waitOpen");
  });

  it("finishing the device check does nothing before check-in", () => {
    const state = reduce(confirmed(), { type: "DEVICES_DONE", result: devicesOk, flagged: false });
    expect(state.step).toBe("waitCheckIn");
    expect(state.context.deviceResult).toBeNull();
  });

  it("an event that changes nothing returns the same state", () => {
    const state = confirmed();
    expect(reduce(state, { type: "START_REQUESTED" })).toBe(state);
  });
});

describe("starting", () => {
  const ready = () =>
    run(
      [
        { type: "CHECKED_IN" },
        { type: "EXAM_OPENED" },
        { type: "DEVICES_DONE", result: devicesOk, flagged: false },
        { type: "START_REQUESTED" },
      ],
      confirmed(),
    );

  it("a 409 goes back to ready with notStartable, then follows the reloaded status", () => {
    let state = reduce(ready(), { type: "START_FAILED", notStartable: true });
    expect(state).toMatchObject({ step: "startError", context: { error: "notStartable" } });
    state = reduce(state, {
      type: "STATUS_LOADED",
      status: status({ status: "devicesChecked", examOpen: true, shiftEnded: true }),
    });
    expect(state).toMatchObject({ step: "ended", context: { endedReason: "shiftEnded" } });
  });

  it("a server error goes back to ready with a start error", () => {
    const state = reduce(ready(), { type: "START_FAILED", notStartable: false });
    expect(state).toMatchObject({ step: "startError", context: { error: "start" } });
  });
});

describe("shift end, cancellation, choosing again, signing out", () => {
  it("shift end before Start ends the flow", () => {
    const state = run(
      [{ type: "CHECKED_IN" }, { type: "DEVICES_DONE", result: devicesOk, flagged: false }, { type: "SHIFT_ENDED" }],
      confirmed(),
    );
    expect(state).toMatchObject({ step: "ended", context: { endedReason: "shiftEnded" } });
  });

  it("cancellation ends the flow", () => {
    expect(reduce(confirmed(), { type: "CANCELLED" })).toMatchObject({
      step: "ended",
      context: { endedReason: "cancelled" },
    });
  });

  it("shift end during the exam is left to the exam screen", () => {
    const inExam = confirmed(status({ status: "inProgress", sessionId: "s" }));
    expect(reduce(inExam, { type: "SHIFT_ENDED" }).step).toBe("inExam");
  });

  it("choose another exam only when there are several", () => {
    expect(reduce(confirmed(), { type: "CHOOSE_ANOTHER" }).step).toBe("waitCheckIn");
    const several = confirmed(status(), [enrollment("enr-1"), enrollment("enr-2")]);
    const back = reduce(several, { type: "CHOOSE_ANOTHER" });
    expect(back).toMatchObject({ step: "confirmExam", context: { enrollment: null, status: null } });
  });

  it("signing out resets everything", () => {
    expect(reduce(confirmed(), { type: "SIGNED_OUT" })).toBe(initialState);
  });
});
