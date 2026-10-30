import { describe, expect, it, vi } from "vitest";
import { ApiFailure } from "@/api/client";
import type { Enrollment, EnrollmentStatus } from "@shared/domain/enrollment";
import { createMockEnrollmentEvents } from "@/lib/realtime/enrollmentEvents";
import { createTestDayStore } from "../store/testDayStore";
import { createTestDayController } from "./controller";
import type { TestDayPorts } from "./types";
import { NOW, devicesOk, enrollment, session, status } from "./fixtures";

function setup(opts: { list?: Enrollment[]; status?: EnrollmentStatus } = {}) {
  let currentStatus = opts.status ?? status();
  const events = createMockEnrollmentEvents();
  const api = {
    listTodayEnrollments: vi.fn(async () => opts.list ?? [enrollment("enr-1")]),
    getEnrollmentStatus: vi.fn(async () => currentStatus),
    reportDeviceCheck: vi.fn(async (_id: string, body: { cameraOk: boolean }) => ({
      flagged: !body.cameraOk,
    })),
    startEnrollment: vi.fn(async () => session),
    isNotStartable: (e: unknown) =>
      e instanceof ApiFailure && e.detail.kind === "server" && e.detail.status === 409,
  };
  const ports: TestDayPorts = { api, events, clock: { now: () => NOW } };
  const store = createTestDayStore();
  const controller = createTestDayController({
    ports,
    dispatch: (e) => store.getState().dispatch(e),
    getState: () => store.getState().state,
  });
  return {
    api,
    events,
    controller,
    step: () => store.getState().state.step,
    context: () => store.getState().state.context,
    setStatus: (s: Partial<EnrollmentStatus>) => {
      currentStatus = { ...currentStatus, ...s };
    },
  };
}

describe("test-day controller", () => {
  it("runs the whole flow on realtime events", async () => {
    const t = setup();
    await t.controller.signedIn();
    expect(t.step()).toBe("confirmExam");

    await t.controller.confirmExam("enr-1");
    expect(t.step()).toBe("waitCheckIn");
    expect(t.events.subscriberCount()).toBe(1);

    t.events.emit({ type: "CHECKED_IN" });
    expect(t.step()).toBe("devices");

    await t.controller.devicesDone(devicesOk);
    expect(t.api.reportDeviceCheck).toHaveBeenCalledWith("enr-1", {
      cameraOk: true,
      gestureAvailable: true,
      audioOk: true,
    });
    expect(t.step()).toBe("waitOpen");

    t.events.emit({ type: "EXAM_OPENED" });
    expect(t.step()).toBe("ready");

    await t.controller.start();
    expect(t.step()).toBe("inExam");
    expect(t.context().session).toEqual(session);
    expect(t.events.subscriberCount()).toBe(0);
  });

  it("resumes a running exam without listening for events (UC-18)", async () => {
    const t = setup({
      list: [enrollment("enr-1", { status: "inProgress" })],
      status: status({ status: "inProgress", sessionId: "sess-9" }),
    });
    await t.controller.signedIn();
    expect(t.step()).toBe("inExam");
    expect(t.context().sessionId).toBe("sess-9");
    expect(t.events.subscriberCount()).toBe(0);
  });

  it("goes straight to the device check when already checked in", async () => {
    const t = setup({ status: status({ status: "checkedIn" }) });
    await t.controller.signedIn();
    await t.controller.confirmExam("enr-1");
    expect(t.step()).toBe("devices");
  });

  it("retries after a load failure", async () => {
    const t = setup();
    t.api.listTodayEnrollments.mockRejectedValueOnce(new ApiFailure({ kind: "network" }));
    await t.controller.signedIn();
    expect(t.context().error).toBe("load");
    await t.controller.retryLoad();
    expect(t.step()).toBe("confirmExam");
  });

  it("stays on the device check when the report fails", async () => {
    const t = setup({ status: status({ status: "checkedIn" }) });
    await t.controller.signedIn();
    await t.controller.confirmExam("enr-1");
    t.api.reportDeviceCheck.mockRejectedValueOnce(new ApiFailure({ kind: "network" }));
    await t.controller.devicesDone(devicesOk);
    expect(t.step()).toBe("devices");
    expect(t.context().error).toBe("deviceReport");
    await t.controller.devicesDone(devicesOk);
    expect(t.step()).toBe("waitOpen");
  });

  it("on 409 reloads the status and follows it", async () => {
    const t = setup({ status: status({ status: "checkedIn", examOpen: true }) });
    await t.controller.signedIn();
    await t.controller.confirmExam("enr-1");
    await t.controller.devicesDone(devicesOk);
    expect(t.step()).toBe("ready");

    t.api.startEnrollment.mockRejectedValueOnce(new ApiFailure({ kind: "server", status: 409 }));
    t.setStatus({ status: "devicesChecked", shiftEnded: true });
    await t.controller.start();
    expect(t.step()).toBe("ended");
    expect(t.context().endedReason).toBe("shiftEnded");
    expect(t.events.subscriberCount()).toBe(0);
  });

  it("on a server error stays ready so the student can try again", async () => {
    const t = setup({ status: status({ status: "checkedIn", examOpen: true }) });
    await t.controller.signedIn();
    await t.controller.confirmExam("enr-1");
    await t.controller.devicesDone(devicesOk);
    t.api.startEnrollment.mockRejectedValueOnce(new ApiFailure({ kind: "server", status: 500 }));
    await t.controller.start();
    expect(t.step()).toBe("ready");
    expect(t.context().error).toBe("start");
    await t.controller.start();
    expect(t.step()).toBe("inExam");
  });

  it("choosing another exam stops listening to the first one", async () => {
    const t = setup({ list: [enrollment("enr-1"), enrollment("enr-2")] });
    await t.controller.signedIn();
    await t.controller.confirmExam("enr-1");
    expect(t.events.subscriberCount()).toBe(1);
    t.controller.chooseAnother();
    expect(t.step()).toBe("confirmExam");
    expect(t.events.subscriberCount()).toBe(0);
  });

  it("signing out stops listening and resets", async () => {
    const t = setup();
    await t.controller.signedIn();
    await t.controller.confirmExam("enr-1");
    t.controller.signOut();
    expect(t.step()).toBe("signIn");
    expect(t.events.subscriberCount()).toBe(0);
  });

  it("does not call /start before the exam is ready", async () => {
    const t = setup();
    await t.controller.signedIn();
    await t.controller.confirmExam("enr-1");
    await t.controller.start();
    expect(t.api.startEnrollment).not.toHaveBeenCalled();
  });
});
