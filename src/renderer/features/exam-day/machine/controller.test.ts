import { describe, expect, it, vi } from "vitest";
import { waitFor } from "@testing-library/react";
import { ApiFailure } from "@/api/client";
import type { Enrollment, EnrollmentStatus } from "@shared/domain/enrollment";
import { applyEvent, createMockEnrollmentEvents, type EnrollmentEvent } from "@/lib/realtime/enrollmentEvents";
import { createTestDayStore } from "../store/testDayStore";
import { createTestDayController } from "./controller";
import { NOW, devicesOk, enrollment, session, status } from "./fixtures";

function deferred<T>() { let resolve!: (value: T) => void; const promise = new Promise<T>((done) => { resolve = done; }); return { promise, resolve }; }

function setup(opts: { list?: Enrollment[]; status?: EnrollmentStatus } = {}) {
  let currentStatus = opts.status ?? status();
  const events = createMockEnrollmentEvents();
  const api = {
    listTodaySchedules: vi.fn(async () => opts.list ?? [enrollment("enr-1")]),
    getEnrollmentStatus: vi.fn(async () => currentStatus),
    reportDeviceCheck: vi.fn(async (_id: string, body: { cameraOk: boolean }) => {
      currentStatus = { ...currentStatus, status: "devicesChecked" };
      return { flagged: !body.cameraOk };
    }),
    startEnrollment: vi.fn(async () => session),
    isNotStartable: (e: unknown) => e instanceof ApiFailure && e.detail.kind === "server" && e.detail.status === 409,
  };
  const store = createTestDayStore();
  const controller = createTestDayController({ ports: { api, events, clock: { now: () => NOW } },
    dispatch: (event) => store.getState().dispatch(event), getState: () => store.getState().state });
  return { api, events, controller,
    step: () => store.getState().state.step,
    context: () => store.getState().state.context,
    emit: (event: EnrollmentEvent) => { currentStatus = applyEvent(currentStatus, event); events.emit(event); },
    setStatus: (s: Partial<EnrollmentStatus>) => { currentStatus = { ...currentStatus, ...s }; },
  };
}
async function enterDevices(t: ReturnType<typeof setup>) {
  await t.controller.signedIn(); await t.controller.confirmExam("enr-1");
  if (t.step() === "waitCheckIn") t.emit({ type: "CHECKED_IN" });
  expect(t.step()).toBe("devices");
}

describe("automatic exam admission", () => {
  it("waits for lecturer opening, then enters without a Start action", async () => {
    const t = setup(); await enterDevices(t);
    await t.controller.devicesDone(devicesOk);
    expect(t.step()).toBe("waitOpen"); expect(t.api.startEnrollment).not.toHaveBeenCalled();
    t.emit({ type: "EXAM_OPENED" });
    await waitFor(() => expect(t.step()).toBe("inExam"));
    expect(t.context().session).toEqual(session); expect(t.api.startEnrollment).toHaveBeenCalledOnce();
    expect(t.events.subscriberCount()).toBe(0);
  });

  it("enters immediately after reporting checks when the lecturer already opened", async () => {
    const t = setup({ status: status({ status: "checkedIn", examOpen: true }) });
    await enterDevices(t); expect(t.api.startEnrollment).not.toHaveBeenCalled();
    await t.controller.devicesDone(devicesOk);
    expect(t.step()).toBe("inExam"); expect(t.context().deviceResult).toEqual(devicesOk);
  });

  it("remembers opening during a pending device report and waits for its acknowledgement", async () => {
    const t = setup(); await enterDevices(t);
    const gate = deferred<{ flagged: boolean }>(); t.api.reportDeviceCheck.mockReturnValueOnce(gate.promise);
    const reporting = t.controller.devicesDone(devicesOk);
    t.emit({ type: "EXAM_OPENED" }); await Promise.resolve();
    expect(t.api.startEnrollment).not.toHaveBeenCalled();
    gate.resolve({ flagged: false }); await reporting;
    expect(t.step()).toBe("inExam");
  });

  it("does not start after a failed device report", async () => {
    const t = setup({ status: status({ status: "checkedIn", examOpen: true }) }); await enterDevices(t);
    t.api.reportDeviceCheck.mockRejectedValueOnce(new Error("offline"));
    await t.controller.devicesDone(devicesOk);
    expect(t.context().error).toBe("deviceReport"); expect(t.api.startEnrollment).not.toHaveBeenCalled();
    await t.controller.devicesDone(devicesOk); expect(t.step()).toBe("inExam");
  });

  it("deduplicates device callbacks, repeated events and recovery while admission is in flight", async () => {
    const t = setup(); await enterDevices(t);
    const first = t.controller.devicesDone(devicesOk), second = t.controller.devicesDone(devicesOk);
    await Promise.all([first, second]); expect(t.api.reportDeviceCheck).toHaveBeenCalledOnce();
    const gate = deferred<typeof session>(); t.api.startEnrollment.mockReturnValueOnce(gate.promise);
    t.emit({ type: "EXAM_OPENED" }); t.emit({ type: "EXAM_OPENED" });
    await waitFor(() => expect(t.api.startEnrollment).toHaveBeenCalledOnce());
    t.emit({ type: "EXAM_OPENED" }); const retry = t.controller.retryStart();
    gate.resolve(session); await retry;
    expect(t.step()).toBe("inExam"); expect(t.api.startEnrollment).toHaveBeenCalledOnce();
  });

  it.each(["CANCELLED", "SHIFT_ENDED"] as const)("lets %s win over opening in the same event batch", async (type) => {
    const t = setup(); await enterDevices(t); await t.controller.devicesDone(devicesOk);
    t.emit({ type: "EXAM_OPENED" }); t.emit({ type });
    await Promise.resolve(); await Promise.resolve();
    expect(t.step()).toBe("ended"); expect(t.api.startEnrollment).not.toHaveBeenCalled();
  });

  it.each(["CANCELLED", "SHIFT_ENDED"] as const)("ignores an admission response after %s", async (type) => {
    const t = setup(); await enterDevices(t); await t.controller.devicesDone(devicesOk);
    const gate = deferred<typeof session>(); t.api.startEnrollment.mockReturnValueOnce(gate.promise);
    t.emit({ type: "EXAM_OPENED" }); await waitFor(() => expect(t.step()).toBe("starting"));
    t.emit({ type }); gate.resolve(session); await Promise.resolve(); await Promise.resolve();
    expect(t.step()).toBe("ended"); expect(t.context().session).toBeNull();
  });

  it("ignores old admission after sign-out and re-entry to the same enrollment", async () => {
    const t = setup(); await enterDevices(t); await t.controller.devicesDone(devicesOk);
    const gate = deferred<typeof session>(); t.api.startEnrollment.mockReturnValueOnce(gate.promise);
    t.emit({ type: "EXAM_OPENED" }); await waitFor(() => expect(t.step()).toBe("starting"));
    t.controller.signOut(); await enterDevices(t);
    gate.resolve(session); await Promise.resolve(); await Promise.resolve();
    expect(t.step()).toBe("devices"); expect(t.context().session).toBeNull();
  });

  it("ignores a device report completed after sign-out", async () => {
    const t = setup(); await enterDevices(t);
    const gate = deferred<{ flagged: boolean }>(); t.api.reportDeviceCheck.mockReturnValueOnce(gate.promise);
    const pending = t.controller.devicesDone(devicesOk); t.controller.signOut(); gate.resolve({ flagged: true }); await pending;
    expect(t.step()).toBe("signIn"); expect(t.context().deviceResult).toBeNull();
    expect(t.api.startEnrollment).not.toHaveBeenCalled();
  });

  it("recovers a successful start whose response was lost without reposting", async () => {
    const t = setup({ status: status({ status: "checkedIn", examOpen: true }) }); await enterDevices(t);
    t.api.startEnrollment.mockImplementationOnce(async () => {
      t.setStatus({ status: "inProgress", sessionId: "existing-session" });
      throw new ApiFailure({ kind: "network" });
    });
    await t.controller.devicesDone(devicesOk);
    expect(t.step()).toBe("inExam"); expect(t.context().sessionId).toBe("existing-session");
    expect(t.context().session).toBeNull(); expect(t.api.startEnrollment).toHaveBeenCalledOnce();
  });

  it("keeps an error stable until explicit recovery reconciles and retries", async () => {
    const t = setup({ status: status({ status: "checkedIn", examOpen: true }) }); await enterDevices(t);
    t.api.startEnrollment.mockRejectedValueOnce(new ApiFailure({ kind: "server", status: 500 }));
    await t.controller.devicesDone(devicesOk);
    expect(t.step()).toBe("startError"); expect(t.context().error).toBe("start");
    t.emit({ type: "EXAM_OPENED" }); await Promise.resolve();
    expect(t.api.startEnrollment).toHaveBeenCalledOnce();
    await t.controller.retryStart();
    expect(t.step()).toBe("inExam"); expect(t.api.startEnrollment).toHaveBeenCalledTimes(2);
    expect(t.api.getEnrollmentStatus).toHaveBeenCalledTimes(3);
  });

  it.each([false, true])("reconciles 409 to waiting or ended (ended=%s)", async (ended) => {
    const t = setup({ status: status({ status: "checkedIn", examOpen: true }) }); await enterDevices(t);
    t.api.startEnrollment.mockImplementationOnce(async () => {
      t.setStatus({ examOpen: false, shiftEnded: ended });
      throw new ApiFailure({ kind: "server", status: 409 });
    });
    await t.controller.devicesDone(devicesOk);
    expect(t.step()).toBe(ended ? "ended" : "waitOpen");
    expect(t.api.startEnrollment).toHaveBeenCalledOnce();
    if (!ended) { t.emit({ type: "EXAM_OPENED" }); await waitFor(() => expect(t.step()).toBe("inExam")); }
  });

  it("does not POST again when status reconciliation is unavailable", async () => {
    const t = setup({ status: status({ status: "checkedIn", examOpen: true }) }); await enterDevices(t);
    t.api.startEnrollment.mockRejectedValueOnce(new Error("dropped"));
    t.api.getEnrollmentStatus.mockRejectedValue(new Error("offline"));
    await t.controller.devicesDone(devicesOk); expect(t.step()).toBe("startError");
    await t.controller.retryStart(); expect(t.step()).toBe("startError");
    expect(t.api.startEnrollment).toHaveBeenCalledOnce();
  });

  it("resumes a running session without another start or device check", async () => {
    const t = setup({ list: [enrollment("enr-1", { status: "inProgress" })],
      status: status({ status: "inProgress", sessionId: "sess-9" }) });
    await t.controller.signedIn();
    expect(t.step()).toBe("inExam"); expect(t.context().sessionId).toBe("sess-9");
    expect(t.api.startEnrollment).not.toHaveBeenCalled(); expect(t.events.subscriberCount()).toBe(0);
  });

  it("rejects an in-progress status without a usable session identity", async () => {
    const t = setup({ list: [enrollment("enr-1", { status: "inProgress" })],
      status: status({ status: "inProgress", sessionId: "" }) });
    await t.controller.signedIn(); expect(t.step()).toBe("startError");
    await t.controller.retryStart(); expect(t.step()).toBe("startError");
    expect(t.api.startEnrollment).not.toHaveBeenCalled();
  });

  it("retries loading and detaches realtime on changing the selected exam", async () => {
    const t = setup({ list: [enrollment("enr-1"), enrollment("enr-2")] });
    t.api.listTodaySchedules.mockRejectedValueOnce(new Error("offline"));
    await t.controller.signedIn(); expect(t.context().error).toBe("availability");
    await t.controller.retryLoad(); await t.controller.confirmExam("enr-1");
    expect(t.events.subscriberCount()).toBe(1); t.controller.chooseAnother();
    expect(t.step()).toBe("confirmExam"); expect(t.events.subscriberCount()).toBe(0);
    await t.controller.retryStart(); expect(t.api.startEnrollment).not.toHaveBeenCalled();
  });

  it("disposal ignores a late admission reply", async () => {
    const t = setup(); await enterDevices(t); await t.controller.devicesDone(devicesOk);
    const gate = deferred<typeof session>(); t.api.startEnrollment.mockReturnValueOnce(gate.promise);
    t.emit({ type: "EXAM_OPENED" }); await waitFor(() => expect(t.step()).toBe("starting"));
    t.controller.dispose(); gate.resolve(session); await Promise.resolve(); await Promise.resolve();
    expect(t.context().session).toBeNull(); expect(t.events.subscriberCount()).toBe(0);
  });
});
