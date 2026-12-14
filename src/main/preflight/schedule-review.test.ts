// @vitest-environment node
import { expect, it, vi } from "vitest";
import { capabilities, type Observation } from "@shared/contracts/preflight";
import { createPreflight } from "./coordinator";
import { createScheduleSource } from "./schedule-source";

const scheduleId = "11111111-1111-4111-8111-111111111111";
const enrollmentId = "22222222-2222-4222-8222-222222222222";
const userId = "33333333-3333-4333-8333-333333333333";
const base = "https://api.example.edu/api/v1";

const entry = (state: string, overrides: Record<string, unknown> = {}) => ({
  examScheduleId: scheduleId, enrollmentId, state, canEnterWaitingRoom: true, canStartExam: state === "ReadyToStart", scheduleStatus: "Open",
  attendanceStatus: "Present", openedAt: null, attemptId: null, serverTime: "2031-03-09T08:00:00+00:00", messageCode: "OK", announcementText: "ok", ...overrides,
});
const me = { userId, universityId: "44444444-4444-4444-8444-444444444444", fullName: "Student", email: "s@example.edu", role: "Student", mustChangePassword: false };
const envelope = (data: unknown) => new Response(JSON.stringify({ success: true, message: "", data, errors: null }), { status: 200 });
const failure = (status: number) => new Response(JSON.stringify({ success: false, message: "no", data: null, errors: ["x"] }), { status });

function host(options: { state?: string; entryOverrides?: Record<string, unknown>; entryResponse?: () => Response | Promise<Response>; meResponse?: () => Response; schedules?: unknown; token?: string | null; baseUrl?: string; httpHosts?: readonly string[]; observe?: () => Promise<Partial<Record<typeof capabilities[number], Observation>>> } = {}) {
  let now = 1_000_000;
  const fetch = vi.fn(async (url: string) => {
    if (url.endsWith("/entry-status")) return options.entryResponse ? options.entryResponse() : envelope(entry(options.state ?? "ReadyToStart", options.entryOverrides));
    if (url.endsWith("/auth/me")) return options.meResponse ? options.meResponse() : envelope(me);
    if (url.startsWith(`${base}/me/exam-schedules?`) && options.schedules) return envelope(options.schedules);
    return failure(404);
  });
  const token = vi.fn(async () => options.token === undefined ? "student-token" : options.token);
  const schedule = createScheduleSource({ baseUrl: options.baseUrl ?? base, httpHosts: options.httpHosts, token, fetch: fetch as unknown as typeof globalThis.fetch, now: () => now });
  const preflight = createPreflight({ now: () => now, observe: options.observe ?? (async () => ({})), schedule });
  return { preflight, fetch, token, setNow: (value: number) => { now = value; } };
}
const prepared = async (h: ReturnType<typeof host>) => {
  const outcome = await h.preflight.prepareSchedule({ scheduleId });
  if (!outcome.ok) throw new Error(`refused: ${outcome.reason}`);
  return outcome.preflight;
};

it("reviews a schedule using the enrollment from the existing entry status, with a local main-owned policy", async () => {
  const h = host();
  const result = await prepared(h);
  expect(result.policy).toMatchObject({
    schemaVersion: 2, authority: "main-local", scheduleId, enrollmentId, candidateId: userId,
    exit: { staffAuthorizationRequired: true, emergencyExit: true },
    navigation: { app: [], resources: [], api: [], media: [], authentication: [] }, forbiddenApplications: [],
    clipboard: { clearOnEntry: true },
  });
  expect(result.policy.expiresAt - result.policy.issuedAt).toBeLessThanOrEqual(300_000);
  // Only existing read endpoints are used, with the stored sign-in; no policy retrieval.
  const urls = h.fetch.mock.calls.map(([url]) => url.split("?")[0]);
  expect(urls.sort()).toEqual([`${base}/auth/me`, `${base}/me/exam-schedules`, `${base}/me/exam-schedules/${scheduleId}/entry-status`].sort());
  // The schedule list could not be read, so the shift end is unknown and the lease falls back to its ceiling.
  expect(result.policy).not.toHaveProperty("windowEndsAt");
  for (const [, init] of h.fetch.mock.calls as unknown as [string, RequestInit][]) expect((init.headers as Record<string, string>).Authorization).toBe("Bearer student-token");
});

it.each(["WaitingForOpen", "ReadyToStart", "InProgress"])("permits review in the %s state", async state => {
  const result = await prepared(host({ state, entryOverrides: state === "InProgress" ? { attemptId: "55555555-5555-4555-8555-555555555555" } : {} }));
  expect(result.policy).toMatchObject({ scheduleId, enrollmentId });
});

it.each(["NotCheckedIn", "Absent", "IdentityPending", "Submitted", "CheckedOut", "Unavailable"])("refuses review in the %s state without building a policy", async state => {
  expect(await host({ state, entryOverrides: { canEnterWaitingRoom: true, canStartExam: true } }).preflight.prepareSchedule({ scheduleId })).toEqual({ ok: false, reason: "ineligible" });
});

it("keeps the exam service permission flags as the gate for waiting and starting review", async () => {
  expect(await host({ state: "WaitingForOpen", entryOverrides: { canEnterWaitingRoom: false } }).preflight.prepareSchedule({ scheduleId })).toEqual({ ok: false, reason: "ineligible" });
  expect(await host({ state: "ReadyToStart", entryOverrides: { canEnterWaitingRoom: true, canStartExam: false } }).preflight.prepareSchedule({ scheduleId })).toEqual({ ok: false, reason: "ineligible" });
});

it.each([
  ["not found", () => failure(404), "not-found"],
  ["unauthorized", () => failure(401), "unauthorized"],
  ["forbidden", () => failure(403), "unauthorized"],
  ["server error", () => failure(500), "unavailable"],
  ["malformed body", () => new Response("<html>", { status: 200 }), "unavailable"],
  ["a different schedule", () => envelope(entry("ReadyToStart", { examScheduleId: "99999999-9999-4999-8999-999999999999" })), "unavailable"],
] as const)("maps an entry-status response of %s to a typed refusal", async (_name, entryResponse, reason) => {
  expect(await host({ entryResponse }).preflight.prepareSchedule({ scheduleId })).toEqual({ ok: false, reason });
});

it("refuses without a stored sign-in, a network, a student identity or a secure endpoint", async () => {
  expect(await host({ token: null }).preflight.prepareSchedule({ scheduleId })).toEqual({ ok: false, reason: "unauthorized" });
  expect(await host({ entryResponse: () => { throw new Error("offline"); } }).preflight.prepareSchedule({ scheduleId })).toEqual({ ok: false, reason: "unavailable" });
  expect(await host({ meResponse: () => envelope({ ...me, role: "Examiner" }) }).preflight.prepareSchedule({ scheduleId })).toEqual({ ok: false, reason: "unauthorized" });
  const insecure = host({ baseUrl: "http://api.example.edu/api/v1" });
  expect(await insecure.preflight.prepareSchedule({ scheduleId })).toEqual({ ok: false, reason: "unavailable" });
  expect(insecure.fetch).not.toHaveBeenCalled();
  expect(insecure.token).not.toHaveBeenCalled();
});

it("reviews over HTTP only for a host a development build has explicitly allowed", async () => {
  const testServer = "http://10.0.0.5:8080/api/v1";
  const allowed = host({ baseUrl: testServer, httpHosts: ["10.0.0.5:8080"] });
  expect((await prepared(allowed)).policy).toMatchObject({ scheduleId, enrollmentId });
  for (const [url, init] of allowed.fetch.mock.calls as unknown as [string, RequestInit][]) {
    expect(url.startsWith(`${testServer}/`)).toBe(true);
    expect(init.redirect).toBe("error");
  }
  // A bare host name allows that host on any port.
  expect((await host({ baseUrl: testServer, httpHosts: ["10.0.0.5"] }).preflight.prepareSchedule({ scheduleId })).ok).toBe(true);
  for (const httpHosts of [[], ["10.0.0.6"], ["10.0.0.5:9090"]]) {
    const refused = host({ baseUrl: testServer, httpHosts });
    expect(await refused.preflight.prepareSchedule({ scheduleId })).toEqual({ ok: false, reason: "unavailable" });
    expect(refused.fetch).not.toHaveBeenCalled();
    expect(refused.token).not.toHaveBeenCalled();
  }
  // The allowance never relaxes the other endpoint rules or the response bounds.
  expect((await host({ baseUrl: "http://u:p@10.0.0.5:8080/api/v1", httpHosts: ["10.0.0.5"] }).preflight.prepareSchedule({ scheduleId })).ok).toBe(false);
  const oversized = host({ baseUrl: testServer, httpHosts: ["10.0.0.5"], entryResponse: () => envelope(entry("ReadyToStart", { announcementText: "x".repeat(70_000) })) });
  expect(await oversized.preflight.prepareSchedule({ scheduleId })).toEqual({ ok: false, reason: "unavailable" });
});

it("never accepts a renderer-supplied policy or extra scope fields", async () => {
  const h = host();
  await expect(h.preflight.prepareSchedule({ scheduleId, policy: { forbiddenApplications: [] } })).rejects.toThrow();
  await expect(h.preflight.prepareSchedule({ scheduleId: "not-a-uuid" })).rejects.toThrow();
  await expect(h.preflight.prepareSchedule({ examId: "exam-1", candidateId: "student-1" })).rejects.toThrow();
  expect(h.fetch).not.toHaveBeenCalled();
});

it("blocks entry until every required observation passes; optional gaps are warnings", async () => {
  const pass: Observation = { status: "pass", detail: "native" };
  const blocked = await prepared(host());
  expect(blocked.ready).toBe(false);
  expect(blocked.warnings.length).toBe(blocked.checks.filter(c => !c.required).length);
  const required = ["input-restrictions", "forbidden-applications", "clipboard-clear"];
  const ready = await prepared(host({ observe: async () => Object.fromEntries(required.map(id => [id, pass])) }));
  expect(ready.ready).toBe(true);
  expect(ready.checks.filter(c => c.required).map(c => c.id).sort()).toEqual([...required].sort());
  const optionalOnly = await prepared(host({ observe: async () => ({ "vm-detection": pass, "capture-exclusion": pass }) }));
  expect(optionalOnly.ready).toBe(false);
});

it("reuses each pre-flight only once and keeps review free of restrictions", async () => {
  const h = host();
  const result = await prepared(h);
  expect(await h.preflight.requestEntry(result.preflightId)).toMatchObject({ restrictionsEnabled: false, admissionAvailable: false });
  await expect(h.preflight.requestEntry(result.preflightId)).rejects.toThrow();
});

it("denies entry once the local policy has expired and after a newer review supersedes it", async () => {
  const h = host();
  const first = await prepared(h);
  h.setNow(first.expiresAt + 1);
  await expect(h.preflight.requestEntry(first.preflightId)).rejects.toThrow();
  const second = await prepared(host());
  const h2 = host();
  const a = await prepared(h2);
  const b = await prepared(h2);
  await expect(h2.preflight.requestEntry(a.preflightId)).rejects.toThrow();
  expect(await h2.preflight.requestEntry(b.preflightId)).toMatchObject({ restrictionsEnabled: false });
  expect(second.policy.challenge).not.toBe(first.policy.challenge);
});

it("denies a review whose policy expires while observations run", async () => {
  const h = host({ observe: async () => { h.setNow(1_000_000 + 400_000); return {}; } });
  await expect(h.preflight.prepareSchedule({ scheduleId })).resolves.toEqual({ ok: false, reason: "unavailable" });
});

it("includes main-supplied API navigation prefixes in the local schedule policy when configured", async () => {
  const fetch = vi.fn(async (url: string) => envelope(url.endsWith("/entry-status") ? entry("ReadyToStart") : me));
  const schedule = createScheduleSource({ baseUrl: base, token: async () => "student-token", fetch: fetch as unknown as typeof globalThis.fetch });
  const preflight = createPreflight({ now: () => 1_000_000, observe: async () => ({}), schedule, scheduleApiRules: [`${base}/`] });
  const outcome = await preflight.prepareSchedule({ scheduleId });
  expect(outcome.ok).toBe(true);
  if (outcome.ok) expect(outcome.preflight.policy.navigation.api).toEqual([`${base}/`]);
});

const listed = (id: string, endsAt: string) => ({
  items: [{ schedule: { examScheduleId: id, examName: "PRO192", roomName: "R1", startsAt: "2031-03-09T07:30:00+00:00", endsAt, entryOpensAt: "2031-03-09T07:15:00+00:00", entryClosesAt: "2031-03-09T08:30:00+00:00", status: "Open" }, seatCode: null }],
  pageNumber: 1, pageSize: 50, totalCount: 1, totalPages: 1, hasNextPage: false,
});

it("records the shift end in this computer's clock, corrected by the service's own time", async () => {
  // Service time 08:00; the shift ends at 10:00, two hours later. Local now is 1_000_000 whatever the local clock says.
  const h = host({ schedules: listed(scheduleId, "2031-03-09T10:00:00+00:00") });
  const result = await prepared(h);
  expect(result.policy.windowEndsAt).toBe(1_000_000 + 2 * 3_600_000);
  const list = h.fetch.mock.calls.map(([url]) => url).find(url => url.includes("/me/exam-schedules?"))!;
  expect(new URL(list).searchParams.get("pageSize")).toBe("50");
});

it("leaves the shift end unknown when the schedule is not in the list", async () => {
  const h = host({ schedules: listed("99999999-9999-4999-8999-999999999999", "2031-03-09T10:00:00+00:00") });
  expect((await prepared(h)).policy).not.toHaveProperty("windowEndsAt");
});
