import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { setupServer } from "msw/node";
import { openMockExam, resetTestDayMock, testDayHandlers } from "@/mocks/testDay";
import { ApiFailure } from "./client";
import { createServerClock } from "@/lib/time/serverClock";
import { tokenStore } from "@/lib/auth/tokenStore";
import { getScheduleStatus, listTodaySchedules } from "./testDay";
import { openScheduleAttempt } from "./attempt";
import { pairFor } from "@/mocks/session";
const server = setupServer(...testDayHandlers);
beforeAll(async () => { server.listen({ onUnhandledRequest: "error" }); await tokenStore.set(pairFor("mock-jwt-token")); });
afterEach(() => { server.resetHandlers(); vi.useRealTimers(); vi.restoreAllMocks(); });
afterAll(() => server.close());
function freezeTime(at: number) { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(at); }
const T0 = Date.parse("2026-10-25T08:00:00.000Z");
const scheduleId = "00000000-0000-4000-8000-000000000001";
describe("schedule/attempt API against the simulator", () => {
  it("lists authorized schedules without inventing subject or duration metadata", async () => {
    freezeTime(T0); resetTestDayMock("several", T0);
    const schedules = await listTodaySchedules();
    expect(schedules.map(s => s.scheduleId)).toEqual([scheduleId, "00000000-0000-4000-8000-000000000002", "00000000-0000-4000-8000-000000000003"]);
    expect(schedules[0]).toMatchObject({ subjectCode: "Unknown", durationMinutes: null });
    expect(schedules[0]).not.toHaveProperty("enrollmentId");
  });
  it("advances check-in while waiting for the lecturer fixture action", async () => {
    freezeTime(T0); resetTestDayMock("one", T0);
    expect(await getScheduleStatus(scheduleId)).toMatchObject({ state: "NotCheckedIn", messageCode: "EXAM_CHECK_IN_REQUIRED" });
    vi.setSystemTime(T0 + 9000);
    expect((await getScheduleStatus(scheduleId)).state).toBe("WaitingForOpen");
    vi.setSystemTime(T0 + 41000);
    expect((await getScheduleStatus(scheduleId)).canStartExam).toBe(false);
    openMockExam(scheduleId);
    expect((await getScheduleStatus(scheduleId)).state).toBe("ReadyToStart");
  });
  it("syncs the clock from authoritative serverTime", async () => {
    freezeTime(T0); resetTestDayMock("one", T0);
    const clock = createServerClock(), sync = vi.spyOn(clock, "sync");
    await getScheduleStatus(scheduleId, clock);
    expect(sync).toHaveBeenCalledWith(new Date(T0).toISOString(), T0, T0);
    expect(clock.offsetMs()).toBe(0);
  });
  it("refuses start before opening then uses the ordinary attempt route without a device endpoint", async () => {
    freezeTime(T0); resetTestDayMock("one", T0);
    const early = await openScheduleAttempt(scheduleId).catch((error: unknown) => error);
    expect(early).toMatchObject({ detail: { kind: "conflict", status: 409, code: "EXAM_NOT_OPEN" } });
    vi.setSystemTime(T0 + 41000); openMockExam(scheduleId);
    const attempt = await openScheduleAttempt(scheduleId);
    expect(attempt.durationMinutes).toBe(60);
    expect((await getScheduleStatus(scheduleId)).attemptId).toBe(attempt.attemptId);
  });
  it("does not authorize a token rejected by the simulated provider", async () => {
    freezeTime(T0); resetTestDayMock("checkedIn", T0);
    await tokenStore.set(pairFor("invalid"));
    try { await expect(getScheduleStatus(scheduleId)).rejects.toMatchObject({ detail: { status: 401 } }); }
    finally { await tokenStore.set(pairFor("mock-jwt-token")); }
  });
  it("denies new entry after the cutoff instead of inventing a shortened exam", async () => {
    freezeTime(T0); resetTestDayMock("late", T0); vi.setSystemTime(T0 + 4000);
    await expect(openScheduleAttempt(scheduleId)).rejects.toMatchObject({ detail: { code: "ENTRY_WINDOW_CLOSED" } });
  });
  it("recovers an existing attempt past cutoff with its original deadline and duration", async () => {
    freezeTime(T0); resetTestDayMock("inProgress", T0);
    const entry = await getScheduleStatus(scheduleId);
    expect(entry.state).toBe("InProgress");
    const first = await openScheduleAttempt(scheduleId, { recoverFirst: true });
    vi.setSystemTime(T0 + 1000);
    const second = await openScheduleAttempt(scheduleId, { recoverFirst: true });
    expect(second).toMatchObject({ attemptId: entry.attemptId, endsAt: first.endsAt, durationMinutes: 60 });
  });
  it("preserves an uncertain start failure instead of treating it as a permanent 409", async () => {
    freezeTime(T0); resetTestDayMock("startFails", T0);
    const error = await openScheduleAttempt(scheduleId).catch((error: unknown) => error);
    expect(error).toBeInstanceOf(ApiFailure);
    expect(error).not.toMatchObject({ detail: { kind: "conflict" } });
  });
});
