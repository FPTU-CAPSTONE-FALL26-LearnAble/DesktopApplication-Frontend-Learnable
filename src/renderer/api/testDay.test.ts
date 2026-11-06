import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { setupServer } from "msw/node";
import { openMockExam, resetTestDayMock, testDayHandlers } from "@/mocks/testDay";
import { ApiFailure } from "@/api/client";
import { createServerClock } from "@/lib/time/serverClock";

// fetch của Node không nhận URL tương đối → trỏ API về origin của jsdom trước khi
// nạp client (BASE_URL đọc lúc import).
vi.stubEnv("VITE_API_BASE_URL", `${location.origin}/api/v1`);
const api = await import("./testDay");

const server = setupServer(...testDayHandlers);
beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => {
  server.resetHandlers();
  vi.useRealTimers();
});
afterAll(() => server.close());

/** Chỉ giả Date (để nhảy thời gian), giữ setTimeout thật cho delay() của MSW. */
function freezeTime(at: number) {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(at);
}

const T0 = Date.parse("2026-10-25T08:00:00.000Z");

describe("test-day API against the mock", () => {
  it("lists today's enrolments and parses them", async () => {
    freezeTime(T0);
    resetTestDayMock("several", T0);
    const enrolments = await api.listTodaySchedules();
    expect(enrolments.map((e) => e.scheduleId)).toEqual(["00000000-0000-4000-8000-000000000001", "00000000-0000-4000-8000-000000000002", "00000000-0000-4000-8000-000000000003"]);
    expect(enrolments[0]).toMatchObject({ subjectCode: "Unknown", status: null, enrollmentId: null, durationMinutes: null });
  });

  it("advances check-in by time but opens only on the lecturer fixture action", async () => {
    freezeTime(T0);
    resetTestDayMock("one", T0);
    expect(await api.getEnrollmentStatus("enr-1")).toMatchObject({
      status: "notCheckedIn",
      examOpen: false,
    });
    vi.setSystemTime(T0 + 9_000);
    expect((await api.getEnrollmentStatus("enr-1")).status).toBe("checkedIn");
    vi.setSystemTime(T0 + 41_000);
    expect((await api.getEnrollmentStatus("enr-1")).examOpen).toBe(false);
    openMockExam("enr-1");
    expect((await api.getEnrollmentStatus("enr-1")).examOpen).toBe(true);
  });

  it("syncs the clock from serverTime", async () => {
    freezeTime(T0);
    resetTestDayMock("one", T0);
    const clock = createServerClock();
    const sync = vi.spyOn(clock, "sync");
    await api.getEnrollmentStatus("enr-1", clock);
    expect(sync).toHaveBeenCalledWith(new Date(T0).toISOString(), T0, T0);
    expect(clock.offsetMs()).toBe(0);
  });

  it("refuses to start before the exam opens or before the device check (409)", async () => {
    freezeTime(T0);
    resetTestDayMock("one", T0);
    const early = await api.startEnrollment("enr-1").catch((e: unknown) => e);
    expect(api.isNotStartable(early)).toBe(true);

    vi.setSystemTime(T0 + 41_000); // checked in; lecturer opens, but no device check yet
    openMockExam("enr-1");
    const noDevices = await api.startEnrollment("enr-1").catch((e: unknown) => e);
    expect(api.isNotStartable(noDevices)).toBe(true);

    await api.reportDeviceCheck("enr-1", { cameraOk: true, gestureAvailable: true, audioOk: true });
    const session = await api.startEnrollment("enr-1");
    expect(session.durationMinutes).toBe(90);
    expect((await api.getEnrollmentStatus("enr-1")).status).toBe("inProgress");
  });

  it("flags the session when there is no camera", async () => {
    freezeTime(T0);
    resetTestDayMock("checkedIn", T0);
    const result = await api.reportDeviceCheck("enr-1", {
      cameraOk: false,
      gestureAvailable: false,
      audioOk: true,
    });
    expect(result.flagged).toBe(true);
  });

  it("gives a late student only the time left in the shift", async () => {
    freezeTime(T0);
    resetTestDayMock("late", T0);
    vi.setSystemTime(T0 + 4_000); // checked in at +3 s
    await api.reportDeviceCheck("enr-1", { cameraOk: true, gestureAvailable: true, audioOk: true });
    const session = await api.startEnrollment("enr-1");
    expect(session.durationMinutes).toBe(15);
  });

  it("returns the running session for a student who is resuming", async () => {
    freezeTime(T0);
    resetTestDayMock("inProgress", T0);
    const status = await api.getEnrollmentStatus("enr-1");
    expect(status).toMatchObject({ status: "inProgress", sessionId: "phien-thi-demo-en-v1" });
  });

  it("reports a server error on start as not a 409", async () => {
    freezeTime(T0);
    resetTestDayMock("startFails", T0);
    const error = await api.startEnrollment("enr-1").catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiFailure);
    expect(api.isNotStartable(error)).toBe(false);
  });
});
