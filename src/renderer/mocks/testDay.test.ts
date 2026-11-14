import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { setupServer } from "msw/node";
import { handlers } from "./handlers";
import { openAvailableMockExams, openMockExam, resetTestDayMock, reverseMockAbsence } from "./testDay";
import { getScheduleStatus, listTodaySchedules } from "@/api/testDay";
import { openScheduleAttempt } from "@/api/attempt";
import { tokenStore } from "@/lib/auth/tokenStore";
import { http, HttpResponse } from "msw";
import { pairFor } from "./session";
const server = setupServer(...handlers);
beforeAll(async () => { server.listen({ onUnhandledRequest: "error" }); await tokenStore.set(pairFor("mock-jwt-token")); });
afterAll(() => server.close());

it.each(["closed", "failed"])("rechecks mock confirmation after becoming %s without changing retained state", async outcome => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2031-03-09T01:00:00Z"));
  resetTestDayMock("checkedIn", Date.now() - 9 * 60_000 - 40_000);
  try {
    const [discovered] = await listTodaySchedules();
    const id = discovered.scheduleId;
    expect(await getScheduleStatus(id)).toMatchObject({ state: "WaitingForOpen" });
    const retained = localStorage.getItem("learnable.mock.http.v2");
    if (outcome === "closed") vi.setSystemTime(Date.now() + 60_000);
    else server.use(http.get("*/api/v1/me/exam-schedules/:id/entry-status", () => new HttpResponse(null, { status: 503 })));
    if (outcome === "closed") expect(await getScheduleStatus(id)).toMatchObject({ state: "Unavailable", attemptId: null });
    else await expect(getScheduleStatus(id)).rejects.toMatchObject({ detail: { status: 503 } });
    expect(localStorage.getItem("learnable.mock.http.v2")).toBe(retained);
    if (outcome === "failed") {
      server.resetHandlers();
      expect(await getScheduleStatus(id)).toMatchObject({ state: "WaitingForOpen", attemptId: null });
    }
  } finally { server.resetHandlers(); vi.useRealTimers(); }
});
it("waits for lecturer opening and starts without a fabricated remote device report", async () => {
  resetTestDayMock("checkedIn", Date.now() - 120_000);
  const [schedule] = await listTodaySchedules();
  expect(await getScheduleStatus(schedule.scheduleId)).toMatchObject({ state: "WaitingForOpen", canStartExam: false });
  await expect(openScheduleAttempt(schedule.scheduleId)).rejects.toMatchObject({ detail: { status: 409 } });
  expect(openMockExam(schedule.scheduleId)).toBe(true);
  expect(await getScheduleStatus(schedule.scheduleId)).toMatchObject({ state: "ReadyToStart", canStartExam: true });
  const first = await openScheduleAttempt(schedule.scheduleId);
  expect(await openScheduleAttempt(schedule.scheduleId, { recoverFirst: true })).toMatchObject({ attemptId: first.attemptId, endsAt: first.endsAt });
  expect(await getScheduleStatus(schedule.scheduleId)).toMatchObject({ state: "InProgress", attemptId: first.attemptId });
});
it("keeps selected schedules and attempt identities separate", async () => {
  resetTestDayMock("several", Date.now() - 120_000); openAvailableMockExams();
  const schedules = await listTodaySchedules();
  const first = await openScheduleAttempt(schedules[0].scheduleId);
  const second = await openScheduleAttempt(schedules[1].scheduleId);
  expect(first.attemptId).not.toBe(second.attemptId);
  expect(first.attempt?.examScheduleId).toBe(schedules[0].scheduleId);
  expect(second.attempt?.examScheduleId).toBe(schedules[1].scheduleId);
});
it("does not open a future or expired schedule", async () => {
  resetTestDayMock("none"); openAvailableMockExams();
  const [future] = await listTodaySchedules();
  expect(openMockExam(future.scheduleId)).toBe(false);
  resetTestDayMock("checkedIn", Date.now() - 100 * 60_000);
  const [expired] = await listTodaySchedules();
  expect(openMockExam(expired.scheduleId)).toBe(false);
});

it("blocks new entry after cutoff while recovering an existing attempt", async () => {
  resetTestDayMock("late", Date.now() - 10_000);
  const [late] = await listTodaySchedules();
  expect(await getScheduleStatus(late.scheduleId)).toMatchObject({ state: "Unavailable", canStartExam: false, messageCode: "EXAM_ENTRY_CLOSED" });
  await expect(openScheduleAttempt(late.scheduleId)).rejects.toMatchObject({ detail: { code: "ENTRY_WINDOW_CLOSED" } });
  resetTestDayMock("inProgress");
  const [resuming] = await listTodaySchedules();
  expect(await getScheduleStatus(resuming.scheduleId)).toMatchObject({ state: "InProgress" });
  expect((await openScheduleAttempt(resuming.scheduleId, { recoverFirst: true })).attempt?.status).toBe("Active");
});

it.each([
  ["none", ["Unavailable"]], ["late", ["Unavailable"]],
  ["one", ["NotCheckedIn"]], ["absent", ["Absent"]], ["checkedIn", ["WaitingForOpen"]],
  ["several", ["NotCheckedIn", "NotCheckedIn", "NotCheckedIn"]], ["inProgress", ["InProgress"]],
] as const)("reports authoritative entry states for mock %s", async (scenario, expected) => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2031-03-09T01:00:00Z"));
  resetTestDayMock(scenario, scenario === "checkedIn" ? Date.now() - 120_000 : Date.now());
  try {
    const schedules = await listTodaySchedules();
    const statuses = await Promise.all(schedules.map(schedule => getScheduleStatus(schedule.scheduleId)));
    expect(statuses.map(status => status.state)).toEqual(expected);
  } finally { vi.useRealTimers(); }
});

it("simulates an absent student and reversal back to checked-in", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2031-03-09T01:00:00Z"));
  resetTestDayMock("absent");
  try {
    const [schedule] = await listTodaySchedules();
    expect(await getScheduleStatus(schedule.scheduleId)).toMatchObject({
      state: "Absent",
      attendanceStatus: "Absent",
      canEnterWaitingRoom: false,
      canStartExam: false,
      messageCode: "STUDENT_ABSENT",
    });
    expect(reverseMockAbsence(schedule.scheduleId)).toBe(true);
    expect(await getScheduleStatus(schedule.scheduleId)).toMatchObject({
      state: "WaitingForOpen",
      attendanceStatus: "Present",
      canEnterWaitingRoom: true,
      canStartExam: false,
      messageCode: "EXAM_WAITING_FOR_OPEN",
    });
  } finally { vi.useRealTimers(); }
});

it("reports an absence ahead of the closed entry window, like the exam service", async () => {
  resetTestDayMock("absent", Date.now() - 20 * 60_000);
  const [schedule] = await listTodaySchedules();
  expect(await getScheduleStatus(schedule.scheduleId)).toMatchObject({ state: "Absent", messageCode: "STUDENT_ABSENT" });
});

it("hides a retained closed schedule without deleting stored state", async () => {
  resetTestDayMock("one", Date.now() - 20 * 60_000);
  const before = localStorage.getItem("learnable.mock.http.v2");
  const [schedule] = await listTodaySchedules();
  expect(await getScheduleStatus(schedule.scheduleId)).toMatchObject({ state: "Unavailable" });
  expect(localStorage.getItem("learnable.mock.http.v2")).toBe(before);
});

it("rechecks persisted mock schedules across the cutoff without resetting storage", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2031-03-09T01:00:00Z"));
  resetTestDayMock("several", Date.now() - 9 * 60_000 - 40_000);
  try {
    const schedules = await listTodaySchedules();
    expect((await Promise.all(schedules.map(s => getScheduleStatus(s.scheduleId)))).map(s => s.state))
      .toEqual(["WaitingForOpen", "WaitingForOpen", "NotCheckedIn"]);
    const persisted = localStorage.getItem("learnable.mock.http.v2");
    vi.setSystemTime(Date.now() + 60_000);
    expect((await Promise.all(schedules.map(s => getScheduleStatus(s.scheduleId)))).map(s => s.state))
      .toEqual(["Unavailable", "Unavailable", "NotCheckedIn"]);
    expect((await listTodaySchedules()).map(s => s.scheduleId)).toEqual(schedules.map(s => s.scheduleId));
    expect(localStorage.getItem("learnable.mock.http.v2")).toBe(persisted);
  } finally { vi.useRealTimers(); }
});

it("offers an already-open exam that renews after its entry window closes", async () => {
  resetTestDayMock("open");
  const [schedule] = await listTodaySchedules();
  expect(await getScheduleStatus(schedule.scheduleId)).toMatchObject({ state: "ReadyToStart", canStartExam: true });
  vi.useFakeTimers({ toFake: ["Date"] });
  try {
    vi.setSystemTime(Date.now() + 30 * 60_000);
    const [renewed] = await listTodaySchedules();
    expect(await getScheduleStatus(renewed.scheduleId)).toMatchObject({ state: "ReadyToStart", canStartExam: true });
  } finally { vi.useRealTimers(); }
});
