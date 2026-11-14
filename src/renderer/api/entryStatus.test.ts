import { afterEach, expect, it, vi } from "vitest";
import { getScheduleStatus } from "./testDay";

declare const __ENTRY_PROVIDER_CASES__: { cases: { name: string; path: string; status: number; response: string }[] };
export const entryCases = __ENTRY_PROVIDER_CASES__.cases;
afterEach(() => vi.unstubAllGlobals());

it("retains every provider entry decision, attendance, attempt identity and stable code", async () => {
  for (const wire of entryCases.filter(c => c.status === 200)) {
    const fetcher = vi.fn().mockResolvedValue(new Response(wire.response, { status: wire.status }));
    vi.stubGlobal("fetch", fetcher);
    const expected = JSON.parse(wire.response).data;
    const clock = { sync: vi.fn(), now: () => 0 };
    const result = await getScheduleStatus(expected.examScheduleId, clock);
    expect(result).toEqual(expected);
    expect(fetcher.mock.calls[0][0]).toBe(`/api/v1${wire.path}`);
    expect(clock.sync).toHaveBeenCalledWith(expected.serverTime, expect.any(Number), expect.any(Number));
  }
  const absent = JSON.parse(entryCases.find(c => c.name === "absent")!.response).data;
  const reversed = JSON.parse(entryCases.find(c => c.name === "absent-reversed")!.response).data;
  expect(absent).toMatchObject({ state: "Absent", attendanceStatus: "Absent", canEnterWaitingRoom: false, canStartExam: false });
  expect(reversed).toMatchObject({ state: "WaitingForOpen", attendanceStatus: "Present", canEnterWaitingRoom: true, canStartExam: false });
});

it("preserves an unrecognised entry state and announcement from the exam service", async () => {
  const base = JSON.parse(entryCases.find(c => c.name === "absent")!.response);
  const body = { ...base, data: { ...base.data, state: "IdentityPending", messageCode: "EXAM_IDENTITY_PENDING", announcementText: "Vui lòng xác minh danh tính tại bàn giám thị." } };
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status: 200 })));
  const result = await getScheduleStatus(body.data.examScheduleId);
  expect(result).toMatchObject({ state: "IdentityPending", messageCode: "EXAM_IDENTITY_PENDING", announcementText: body.data.announcementText });
});

it("preserves authentication failure and rejects a status belonging to another schedule", async () => {
  const failure = entryCases.find(c => c.status === 401)!;
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(failure.response, { status: 401 })));
  await expect(getScheduleStatus("wrong")).rejects.toMatchObject({ detail: { kind: "unauthorized" } });
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(entryCases[0].response)));
  await expect(getScheduleStatus("wrong")).rejects.toMatchObject({ detail: { kind: "parse" } });
});
