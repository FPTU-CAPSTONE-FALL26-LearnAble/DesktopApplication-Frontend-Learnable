import { afterEach, expect, it, vi } from "vitest";
import { listTodaySchedules } from "./testDay";
import { schedulesProvider as provider, scheduleResponse } from "./schedulesProviderFixtures";
import { tokenStore } from "@/lib/auth/tokenStore";
import type { SignInPair } from "@shared/contracts/auth";

const pairFor = (accessToken: string, refreshToken = `${accessToken}-refresh`): SignInPair => ({
  accessToken,
  refreshToken,
  accessTokenExpiresAt: new Date(Date.now() + 15 * 60_000).toISOString(),
});

afterEach(() => vi.unstubAllGlobals());

it("loads every authorized page, preserves offsets, and keeps schedule identity distinct", async () => {
  const fetcher = vi.fn();
  for (const page of provider.pages) fetcher.mockResolvedValueOnce(scheduleResponse(page));
  vi.stubGlobal("fetch", fetcher);
  await tokenStore.set(pairFor(provider.pages[0].authorization!.slice(7)));
  const result = await listTodaySchedules(new Date(2031, 2, 9));
  expect(result.map((item) => item.scheduleId)).toEqual(provider.scheduleIds);
  expect(result[20]).toMatchObject({ durationMinutes: null, seat: "Unknown" });
  expect(result[20]).not.toHaveProperty("enrollmentId");
  expect(result[0].shiftStart).toBe("2031-03-09T08:00:00+07:00");
  for (const [index, call] of fetcher.mock.calls.entries()) {
    const url = new URL(call[0], "http://localhost");
    const expected = new URL(provider.pages[index].path, "http://localhost");
    expect(url.pathname).toBe("/api/v1/me/exam-schedules");
    expect(url.searchParams.get("page")).toBe(expected.searchParams.get("page"));
    expect(url.searchParams.get("pageSize")).toBe("20");
    expect(Date.parse(url.searchParams.get("from")!)).toBe(new Date(2031, 2, 9).getTime());
    expect(Date.parse(url.searchParams.get("to")!)).toBe(new Date(2031, 2, 10).getTime());
    expect(call[1].headers.Authorization).toBe(provider.pages[0].authorization);
  }
});

it("returns a real empty page and preserves authentication failures", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(scheduleResponse(provider.empty)));
  expect(await listTodaySchedules()).toEqual([]);
  for (const failure of provider.failures) {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(scheduleResponse(failure)));
    await expect(listTodaySchedules()).rejects.toMatchObject({ detail: { kind: "unauthorized", status: 401 } });
  }
});

it("does not publish a partial list if a later page fails, and retries from page one", async () => {
  const fetcher = vi.fn().mockResolvedValueOnce(scheduleResponse(provider.pages[0])).mockRejectedValueOnce(new TypeError("offline"));
  vi.stubGlobal("fetch", fetcher);
  await expect(listTodaySchedules()).rejects.toMatchObject({ detail: { kind: "network" } });
  for (const page of provider.updatedPages) fetcher.mockResolvedValueOnce(scheduleResponse(page));
  expect((await listTodaySchedules())[20].seat).toBe("CONTRACT-21");
  expect(fetcher.mock.calls[2][0]).toContain("page=1&");
});

it("accepts Draft and Cancelled schedule statuses from the backend contract", async () => {
  const first = JSON.parse(provider.pages[0].response);
  first.data.items = first.data.items.slice(0, 2);
  first.data.items[0].schedule.status = "Cancelled";
  first.data.items[1].schedule.status = "Draft";
  first.data.totalCount = 2;
  first.data.totalPages = 1;
  first.data.hasNextPage = false;
  vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(new Response(JSON.stringify(first), { status: 200 })));
  const result = await listTodaySchedules(new Date(2031, 2, 9));
  expect(result.map(item => item.scheduleStatus)).toEqual(["Cancelled", "Draft"]);
});
