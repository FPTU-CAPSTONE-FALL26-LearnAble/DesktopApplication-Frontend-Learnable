import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { setupServer } from "msw/node";
import { openAvailableMockExams, openMockExam, resetTestDayMock, testDayHandlers } from "./testDay";

const server = setupServer(...testDayHandlers);
const base = new URL("/api/v1", location.href).href;
beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());
async function getStatus(id = "enr-1") {
  return (await fetch(base + "/exam-enrollments/" + id)).json();
}
async function report(id = "enr-1") {
  return fetch(base + "/exam-enrollments/" + id + "/device-check", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ cameraOk: true, audioOk: true, gestureAvailable: true }),
  });
}
async function start(id = "enr-1") {
  return fetch(base + "/exam-enrollments/" + id + "/start", { method: "POST" });
}

describe("lecturer-controlled exam mocks", () => {
  it("does not open an exam just because its scheduled time has passed", async () => {
    resetTestDayMock("checkedIn", Date.now() - 120_000);
    expect((await getStatus()).examOpen).toBe(false);
    await report(); expect((await start()).status).toBe(409);
    expect(openMockExam("enr-1")).toBe(true);
    expect((await getStatus()).examOpen).toBe(true);
    expect(openMockExam("enr-1")).toBe(false);
  });

  it("requires checked devices and returns the same session/deadline on repeated start", async () => {
    resetTestDayMock("checkedIn"); openMockExam("enr-1");
    expect((await start()).status).toBe(409);
    await report();
    const first = await (await start()).json();
    const second = await (await start()).json();
    expect(second.sessionId).toBe(first.sessionId); expect(second.endsAt).toBe(first.endsAt);
    expect(await getStatus()).toMatchObject({ status: "inProgress", sessionId: first.sessionId });
  });

  it("does not open expired or future unavailable enrollments", async () => {
    resetTestDayMock("checkedIn", Date.now() - 100 * 60_000);
    expect(openMockExam("enr-1")).toBe(false);
    resetTestDayMock("none"); openAvailableMockExams();
    expect((await getStatus("enr-9")).examOpen).toBe(false);
  });

  it("keeps separate sessions for different enrollments", async () => {
    resetTestDayMock("several", Date.now() - 120_000); openAvailableMockExams();
    await report("enr-1"); await report("enr-2");
    const one = await (await start("enr-1")).json();
    const two = await (await start("enr-2")).json();
    expect(one.sessionId).not.toBe(two.sessionId);
  });
});
