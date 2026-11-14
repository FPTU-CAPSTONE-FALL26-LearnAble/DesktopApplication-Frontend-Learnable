import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { setupServer } from "msw/node";
import { handlers, PASSWORD_CHANGE_ACCOUNT, resetPasswordChangeAccount } from "./handlers";
import { studentPreferencesSchema } from "@shared/contracts/preferences";
import { gestureConfigurationSchema } from "@shared/contracts/gestureConfiguration";
import { openMockExam, resetTestDayMock, reverseMockAbsence } from "./testDay";
interface Wire { path: string; method?: string; status: number; response: string | unknown; headers?: { location: string | null } }
declare const __ATTEMPT_PROVIDER_CASES__: { cases: (Wire & { name: string })[] };
declare const __ENTRY_PROVIDER_CASES__: { cases: (Wire & { name: string })[] };
declare const __AUTH_PROVIDER_CASES__: { cases: { name: string; login: Wire; me: Wire }[] };
declare const __SCHEDULE_PROVIDER_CASES__: { pages: Wire[] };
declare const __SESSION_PROVIDER_CASES__: { cases: (Wire & { name: string })[] };
declare const __PREFERENCES_PROVIDER_CASES__: { cases: (Wire & { name: string })[] };
declare const __GESTURE_PROVIDER_CASES__: { cases: (Wire & { name: string })[] };
declare const __PASSWORD_PROVIDER_CASES__: { cases: (Wire & { name: string; body: Record<string, string> | null })[] };
const server = setupServer(...handlers);
const base = new URL("/api/v1", location.href).href;
beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterAll(() => server.close());
afterEach(() => { vi.restoreAllMocks(); localStorage.clear(); });
const route = (value: string) => new URL(value, "http://localhost").pathname.replace(/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/gi, ":id");
/** Compare wire keys/types independently of identities, clock, content and paper length.
 * Nullability and enum semantics are additionally checked by adapters and behavior tests.
 * The simulator may omit fields the provider added (the desktop ignores them) but never invent one. */
function compareWire(actual: unknown, expected: unknown) {
  if (actual === null || expected === null) { expect(actual).toBe(expected); return; }
  expect(typeof actual).toBe(typeof expected);
  if (Array.isArray(expected)) {
    expect(Array.isArray(actual)).toBe(true);
    // Items of a mixed array (a paper of several question types) each match some provider item.
    for (const item of actual as unknown[]) if (expected.length) {
      const failures = expected.map(reference => { try { compareWire(item, reference); return null; } catch (error) { return error; } });
      if (failures.every(Boolean)) throw failures[0];
    }
  } else if (typeof expected === "object") {
    expect(Object.keys(expected as object)).toEqual(expect.arrayContaining(Object.keys(actual as object)));
    for (const key of Object.keys(actual as object)) {
      const value = (actual as Record<string, unknown>)[key], reference = (expected as Record<string, unknown>)[key];
      if (key === "audio" && value === null) continue; // The supported demo paper has no recorded audio.
      if (["state", "status", "scheduleStatus", "attendanceStatus", "kind", "questionType", "operationType", "outcome", "reason", "messageCode", "digestVersion"].includes(key)) expect(value).toEqual(reference);
      else compareWire(value, reference);
    }
  }
}
async function capture(provider: Wire, path: string, method = "GET", body?: unknown, token = "mock-jwt-token") {
  expect(route(path)).toBe(route(provider.path));
  expect(method).toBe(provider.method ?? "GET");
  const response = await fetch(`${base}${path}`, { method, headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  expect(response.status).toBe(provider.status);
  // An unauthenticated or expired request is answered with an empty body.
  if (provider.response === "") { expect(await response.text()).toBe(""); return undefined; }
  if (provider.headers?.location) expect(route(response.headers.get("Location")!)).toBe(route(provider.headers.location));
  const data = await response.json();
  const reference = typeof provider.response === "string" ? JSON.parse(provider.response) : provider.response;
  compareWire(data, reference);
  if (data.data?.status === "Submitted") expect(data.data.remainingSeconds).toBe(reference.data.remainingSeconds);
  return data.data;
}
const preferencesWire = (name: string) => __PREFERENCES_PROVIDER_CASES__.cases.find(c => c.name === name)!;
const sessionWire = (name: string) => __SESSION_PROVIDER_CASES__.cases.find(c => c.name === name)!;
const attemptWire = (name: string) => __ATTEMPT_PROVIDER_CASES__.cases.find(c => c.name === name)!;
const entryWire = (name: string) => __ENTRY_PROVIDER_CASES__.cases.find(c => c.name === name)!;

it("aligns simulated sign-in, discovery, entry, answers and deadline receipt with provider routes/statuses/serialization", async () => {
  const auth = __AUTH_PROVIDER_CASES__.cases.find(c => c.name === "Student-email")!;
  await capture(auth.login, "/auth/login", "POST", { identifier: "student", password: "demo" });
  await capture(auth.me, "/auth/me");
  resetTestDayMock("absent", Date.now() - 120_000);
  const schedules = await capture(__SCHEDULE_PROVIDER_CASES__.pages[0], "/me/exam-schedules?from=2000-01-01&to=2099-01-01&page=1&pageSize=20");
  const schedule = schedules.items[0].schedule.examScheduleId;
  await capture(entryWire("absent"), `/me/exam-schedules/${schedule}/entry-status`);
  reverseMockAbsence(schedule);
  await capture(entryWire("absent-reversed"), `/me/exam-schedules/${schedule}/entry-status`);
  await capture(entryWire("waiting-for-open"), `/me/exam-schedules/${schedule}/entry-status`);
  openMockExam(schedule);
  await capture(entryWire("ready"), `/me/exam-schedules/${schedule}/entry-status`);
  const snapshot = await capture(attemptWire("single-created"), `/me/exam-schedules/${schedule}/attempt`, "POST");
  const question = snapshot.questions[0];
  const answer = { operationId: crypto.randomUUID(), baseRevision: 0, revision: 1, answer: { kind: "Single", selectedOptionIds: [question.options[1].optionId] } };
  const path = `/exam-attempts/${snapshot.attemptId}`;
  await capture(attemptWire("single-operation-absent"), `${path}/operations/status`, "POST", { operationIds: [answer.operationId] });
  await capture(attemptWire("single-save"), `${path}/answers/${question.attemptQuestionId}`, "PUT", answer);
  await capture(attemptWire("single-operation-accepted"), `${path}/operations/status`, "POST", { operationIds: [answer.operationId] });
  await capture(attemptWire("single-resumed"), path);
  await capture(attemptWire("single-save-conflict"), `${path}/answers/${question.attemptQuestionId}`, "PUT", { ...answer, operationId: crypto.randomUUID() });
  vi.spyOn(Date, "now").mockReturnValue(Date.parse(snapshot.deadlineAt) + 1000);
  await capture(attemptWire("single-deadline-rejected"), `${path}/answers/${question.attemptQuestionId}`, "PUT", { ...answer, operationId: crypto.randomUUID(), baseRevision: 1, revision: 2 });
  await capture(attemptWire("single-deadline-accepted-replay"), `${path}/answers/${question.attemptQuestionId}`, "PUT", answer);
  await capture(attemptWire("single-finalized"), path);
});

it("aligns simulated final-answer results, replay and operation recovery with the provider", async () => {
  resetTestDayMock("checkedIn", Date.now() - 120_000);
  const schedules = await capture(__SCHEDULE_PROVIDER_CASES__.pages[0], "/me/exam-schedules?from=2000-01-01&to=2099-01-01&page=1&pageSize=20");
  const schedule = schedules.items[0].schedule.examScheduleId;
  openMockExam(schedule);
  const snapshot = await capture(attemptWire("submission-start"), `/me/exam-schedules/${schedule}/attempt`, "POST");
  const question = snapshot.questions[0], path = `/exam-attempts/${snapshot.attemptId}`;
  const final = { operationId: crypto.randomUUID(), attemptQuestionId: question.attemptQuestionId, baseRevision: 0, revision: 1, answer: { kind: "Single", selectedOptionIds: [question.options[0].optionId] } };
  const body = { operationId: crypto.randomUUID(), finalAnswers: [final] };
  await capture(attemptWire("submission-accepted"), `${path}/submit`, "POST", body);
  await capture(attemptWire("submission-finalized"), path);
  await capture(attemptWire("submission-replay"), `${path}/submit`, "POST", body);
  await capture(attemptWire("submission-operation-accepted"), `${path}/operations/status`, "POST", { operationIds: [body.operationId] });
  await capture(attemptWire("submission-not-applied"), `${path}/submit`, "POST", { operationId: crypto.randomUUID(), finalAnswers: [{ ...final, operationId: crypto.randomUUID() }] });
});

it("aligns simulated multiple-response saves, conflict, recovery and submission on a mixed paper with the provider", async () => {
  const schedule = resetTestDayMock("mixed", Date.now() - 120_000).schedules[0].scheduleId;
  const snapshot = await capture(attemptWire("multiple-created"), `/me/exam-schedules/${schedule}/attempt`, "POST");
  type Question = { attemptQuestionId: string; questionType: string; options: { optionId: string }[] };
  const single = snapshot.questions.find((q: Question) => q.questionType === "Single") as Question;
  const multiple = snapshot.questions.find((q: Question) => q.questionType === "Multiple") as Question;
  const [a, b, c] = multiple.options.map(o => o.optionId);
  const path = `/exam-attempts/${snapshot.attemptId}`, answers = (q: Question) => `${path}/answers/${q.attemptQuestionId}`;
  const save = (baseRevision: number, ...selectedOptionIds: string[]) => ({ operationId: crypto.randomUUID(), baseRevision, revision: baseRevision + 1,
    answer: { kind: "Multiple", selectedOptionIds: selectedOptionIds.sort() } });
  await capture(attemptWire("multiple-single-save"), answers(single), "PUT",
    { operationId: crypto.randomUUID(), baseRevision: 0, revision: 1, answer: { kind: "Single", selectedOptionIds: [single.options[1].optionId] } });
  await capture(attemptWire("multiple-save"), answers(multiple), "PUT", save(0, a));
  const more = save(1, a, c);
  await capture(attemptWire("multiple-save-more"), answers(multiple), "PUT", more);
  await capture(attemptWire("multiple-operation-accepted"), `${path}/operations/status`, "POST", { operationIds: [more.operationId] });
  await capture(attemptWire("multiple-operation-absent"), `${path}/operations/status`, "POST", { operationIds: [crypto.randomUUID()] });
  await capture(attemptWire("multiple-snapshot"), path);
  await capture(attemptWire("multiple-save-conflict"), answers(multiple), "PUT", save(0, c));
  // Like the provider, a selection of the wrong kind or with a repeated option is refused.
  for (const answer of [{ kind: "Single", selectedOptionIds: [b] }, { kind: "Multiple", selectedOptionIds: [b, b] }]) {
    const refused = await fetch(`${base}${answers(multiple)}`, { method: "PUT", headers: { Authorization: "Bearer mock-jwt-token", "Content-Type": "application/json" },
      body: JSON.stringify({ operationId: crypto.randomUUID(), baseRevision: 2, revision: 3, answer }) });
    expect(refused.status).toBe(400);
  }
  await capture(attemptWire("multiple-submission"), `${path}/submit`, "POST", { operationId: crypto.randomUUID(),
    finalAnswers: [{ ...save(2, c), attemptQuestionId: multiple.attemptQuestionId }] });
});

it("aligns simulated renewal, refused renewal and logout with the provider", async () => {
  const signedIn = await capture(sessionWire("login"), "/auth/login", "POST", { identifier: "student", password: "demo" });
  const renewed = await capture(sessionWire("renewal"), "/auth/refresh-token", "POST", { refreshToken: signedIn.refreshToken });
  expect(renewed.refreshToken).not.toBe(signedIn.refreshToken);
  // Like the exam service, the simulator revokes the refresh token a renewal used.
  await capture(sessionWire("renewal-refused"), "/auth/refresh-token", "POST", { refreshToken: signedIn.refreshToken });
  await capture(sessionWire("logout"), "/auth/logout", "POST", { refreshToken: renewed.refreshToken });
  await capture(sessionWire("renewal-after-logout"), "/auth/refresh-token", "POST", { refreshToken: renewed.refreshToken });
  await capture(sessionWire("logout-unknown"), "/auth/logout", "POST", { refreshToken: "not-a-refresh-token" });
});

it("aligns the simulated required password change with the provider", async () => {
  resetPasswordChangeAccount();
  const wire = (name: string) => __PASSWORD_PROVIDER_CASES__.cases.find(c => c.name === name)!;
  const temporary = "temporary-password", chosen = "chosen-password";
  const issued = await capture(wire("login-required"), "/auth/login", "POST", { identifier: PASSWORD_CHANGE_ACCOUNT, password: temporary });
  expect(issued.mustChangePassword).toBe(true);
  const token = issued.accessToken;
  expect((await capture(wire("me-required"), "/auth/me", "GET", undefined, token)).mustChangePassword).toBe(true);
  await capture(wire("protected-blocked"), "/me/exam-schedules?page=1&pageSize=20", "GET", undefined, token);
  await capture(wire("change-rejected-current"), "/auth/change-password", "POST", { currentPassword: "not-the-temporary-password", newPassword: chosen }, token);
  await capture(wire("change-rejected"), "/auth/change-password", "POST", { currentPassword: temporary, newPassword: "short" }, token);
  await capture(wire("change-rejected-same"), "/auth/change-password", "POST", { currentPassword: temporary, newPassword: temporary }, token);
  await capture(wire("change-expired"), "/auth/change-password", "POST", { currentPassword: temporary, newPassword: chosen }, "expired-token");
  await capture(wire("change-success"), "/auth/change-password", "POST", { currentPassword: temporary, newPassword: chosen }, token);
  await capture(wire("me-after-change"), "/auth/me", "GET", undefined, token);
  expect((await capture(wire("login-after-change"), "/auth/login", "POST", { identifier: PASSWORD_CHANGE_ACCOUNT, password: chosen })).mustChangePassword).toBe(false);
  resetPasswordChangeAccount();
});

it("aligns the simulated student preferences read with the provider", async () => {
  // The simulated student, like this recorded one, has chosen no voice.
  const recorded = preferencesWire("preferences-beyond-player");
  const preferences = await capture(recorded, "/studentprofiles/me/preferences");
  // The simulator supplies every preference the desktop reads, with values it understands.
  expect(studentPreferencesSchema.safeParse(preferences).success).toBe(true);
  await capture(preferencesWire("preferences-expired"), "/studentprofiles/me/preferences", "GET", undefined, "expired-token");
});

it("aligns the simulated gesture configuration read with the provider", async () => {
  const gestureWire = (name: string) => __GESTURE_PROVIDER_CASES__.cases.find(c => c.name === name)!;
  const configuration = await capture(gestureWire("configuration-enabled"), "/gesture-configurations/current");
  // The simulator supplies everything the desktop honours, with values it understands.
  expect(gestureConfigurationSchema.safeParse(configuration).success).toBe(true);
  // A disabled configuration has the same shape; the simulator's must match it too.
  await capture(gestureWire("configuration-disabled"), "/gesture-configurations/current");
  await capture(gestureWire("configuration-expired"), "/gesture-configurations/current", "GET", undefined, "expired-token");
});
