// @vitest-environment node
import { expect, it, vi } from "vitest";
import { AdmissionRefused, createAdmissionSource } from "./admission-source";

const scheduleId = "11111111-1111-4111-8111-111111111111";
const enrollmentId = "22222222-2222-4222-8222-222222222222";
const userId = "33333333-3333-4333-8333-333333333333";
const attemptId = "44444444-4444-4444-8444-444444444444";
const base = "https://api.example.edu/api/v1";
const startedAt = "2031-03-09T08:00:00+00:00", deadlineAt = "2031-03-09T09:00:00+00:00", serverNow = "2031-03-09T08:05:00+00:00";

const entry = (state: string, overrides: Record<string, unknown> = {}) => ({
  examScheduleId: scheduleId, enrollmentId, state, canEnterWaitingRoom: true, canStartExam: state === "ReadyToStart", scheduleStatus: "Open",
  attendanceStatus: "Present", openedAt: null, attemptId: state === "InProgress" ? attemptId : null, serverTime: serverNow, messageCode: "OK", announcementText: "ok", ...overrides,
});
const me = { userId, universityId: "55555555-5555-4555-8555-555555555555", fullName: "Student", email: "s@example.edu", role: "Student", mustChangePassword: false };
const snapshot = (overrides: Record<string, unknown> = {}) => ({
  attemptId, enrollmentId, examScheduleId: scheduleId, examPaperId: "66666666-6666-4666-8666-666666666666", paperVersion: 1, status: "Active",
  startedAt, deadlineAt, serverNow, remainingSeconds: 3300, durationMinutes: 60, extraTimeMinutes: 0, snapshotVersion: 1,
  questions: [{ attemptQuestionId: "77777777-7777-4777-8777-777777777777", questionType: "Single", position: 1, content: "Q", maxWords: null, audio: null,
    options: [{ optionId: "88888888-8888-4888-8888-888888888888", position: 1, label: "A", content: "a", audio: null }, { optionId: "99999999-9999-4999-8999-999999999999", position: 2, label: "B", content: "b", audio: null }] }],
  answers: [], receipt: null, ...overrides,
});
const envelope = (data: unknown, status = 200) => new Response(JSON.stringify({ success: true, message: "", data, errors: null }), { status });
const failure = (status: number) => new Response(JSON.stringify({ success: false, message: "no", data: null, errors: ["x"] }), { status });

/** A fake of the existing backend routes: attempt lookup (GET) and start (POST) share one route. */
function host(options: { state?: string; entryOverrides?: Record<string, unknown>; lookup?: Array<() => Response | Promise<Response>>; start?: Array<() => Response | Promise<Response>>; token?: string | null } = {}) {
  const lookups = [...(options.lookup ?? [])], starts = [...(options.start ?? [])];
  const calls: string[] = [];
  const fetch = vi.fn(async (url: string, init: RequestInit) => {
    const path = url.slice(base.length);
    calls.push(`${init.method} ${path}`);
    if (path.endsWith("/entry-status")) return envelope(entry(options.state ?? "ReadyToStart", options.entryOverrides));
    if (path === "/auth/me") return envelope(me);
    if (path === `/me/exam-schedules/${scheduleId}/attempt`) return (init.method === "POST" ? starts : lookups).shift()?.() ?? failure(404);
    return failure(404);
  });
  const token = vi.fn(async () => options.token === undefined ? "student-token" : options.token);
  const source = createAdmissionSource({ baseUrl: base, retryDelayMs: 0, token, fetch: fetch as unknown as typeof globalThis.fetch });
  const count = (call: string) => calls.filter(c => c === call).length;
  return { source, fetch, calls, token, starts: () => count(`POST /me/exam-schedules/${scheduleId}/attempt`), lookups: () => count(`GET /me/exam-schedules/${scheduleId}/attempt`) };
}
const ok = (overrides: Record<string, unknown> = {}) => () => envelope(snapshot(overrides));
const rejected = async (promise: Promise<unknown>) => (await promise.then(() => null, (e: unknown) => e)) as AdmissionRefused;

it("returns the existing attempt for an in-progress student without starting another", async () => {
  const h = host({ state: "InProgress", lookup: [ok()] });
  expect(await h.source.admit(scheduleId)).toEqual({ scheduleId, enrollmentId, candidateId: userId, attemptId, deadline: Date.parse(deadlineAt), serverTime: Date.parse(serverNow), status: "Active" });
  expect(h.starts()).toBe(0);
  for (const [, init] of h.fetch.mock.calls as unknown as [string, RequestInit][]) expect((init.headers as Record<string, string>).Authorization).toBe("Bearer student-token");
});

it("looks up read-only first and starts the attempt exactly once when none exists", async () => {
  const h = host({ lookup: [() => failure(404)], start: [ok()] });
  expect(await h.source.admit(scheduleId)).toMatchObject({ attemptId, enrollmentId, candidateId: userId });
  expect([h.lookups(), h.starts()]).toEqual([1, 1]);
});

it.each([
  ["a lost response", () => { throw new TypeError("network"); }],
  ["a server fault", () => failure(503)],
  ["an unreadable body", () => new Response("<html>", { status: 200 })],
])("after %s on start only looks the attempt up again and never starts twice", async (_name, lost) => {
  const h = host({ lookup: [() => failure(404), ok()], start: [lost as () => Response] });
  expect(await h.source.admit(scheduleId)).toMatchObject({ attemptId });
  expect(h.starts()).toBe(1);
});

it("refuses without a second start when the attempt cannot be found after an ambiguous start", async () => {
  const h = host({ lookup: [() => failure(404), () => failure(404)], start: [() => failure(500)] });
  expect((await rejected(h.source.admit(scheduleId))).reason).toBe("unavailable");
  expect(h.starts()).toBe(1);
});

it("never starts when the first lookup is ambiguous", async () => {
  const h = host({ lookup: [() => failure(500), () => failure(500), () => failure(500)] });
  expect((await rejected(h.source.admit(scheduleId))).reason).toBe("unavailable");
  expect(h.starts()).toBe(0);
});

it("reuses one attempt for repeated and concurrent entry", async () => {
  let release!: (value: Response) => void;
  const h = host({ lookup: [() => failure(404)], start: [() => new Promise<Response>(resolve => { release = resolve; })] });
  const first = h.source.admit(scheduleId), second = h.source.admit(scheduleId);
  await vi.waitFor(() => expect(h.starts()).toBe(1));
  release(envelope(snapshot()));
  expect(await first).toEqual(await second);
  expect(h.starts()).toBe(1);
});

it.each(["NotCheckedIn", "WaitingForOpen", "Submitted", "CheckedOut", "Unavailable"])("refuses an ineligible student in the %s state before any attempt call", async state => {
  const h = host({ state });
  expect((await rejected(h.source.admit(scheduleId))).reason).toBe("ineligible");
  expect(h.lookups() + h.starts()).toBe(0);
});

it("reuses the attempt another request created when the start answers with a conflict", async () => {
  const h = host({ lookup: [() => failure(404), ok()], start: [() => failure(409)] });
  expect(await h.source.admit(scheduleId)).toMatchObject({ attemptId });
  expect(h.starts()).toBe(1);
});

it("refuses a start the server refuses definitively and does not retry", async () => {
  const h = host({ lookup: [() => failure(404)], start: [() => failure(403)] });
  expect((await rejected(h.source.admit(scheduleId))).reason).toBe("ineligible");
  expect(h.starts()).toBe(1);
});

it.each([
  ["another schedule", { examScheduleId: "99999999-9999-4999-8999-999999999999" }],
  ["another enrollment", { enrollmentId: "99999999-9999-4999-8999-999999999999" }],
  ["a cancelled attempt", { status: "Cancelled" }],
])("refuses a snapshot for %s", async (_name, overrides) => {
  const h = host({ state: "InProgress", lookup: [ok(overrides)] });
  expect((await rejected(h.source.admit(scheduleId))).reason).toBe("mismatch");
});

it("refuses a snapshot whose attempt differs from the one the entry status names", async () => {
  const h = host({ state: "InProgress", lookup: [ok({ attemptId: "99999999-9999-4999-8999-999999999999" })] });
  expect((await rejected(h.source.admit(scheduleId))).reason).toBe("mismatch");
});

it("refuses without a stored sign-in and never calls the backend", async () => {
  const h = host({ token: null });
  expect((await rejected(h.source.admit(scheduleId))).reason).toBe("unauthorized");
  expect(h.fetch).not.toHaveBeenCalled();
});

it("reads an attempt snapshot for reconciliation without ever starting one", async () => {
  const h = host({ lookup: [ok({ deadlineAt: "2031-03-09T09:30:00+00:00" })] });
  expect(await h.source.attempt(scheduleId)).toMatchObject({ attemptId, enrollmentId, deadline: Date.parse("2031-03-09T09:30:00+00:00") });
  expect(h.starts()).toBe(0);
});
