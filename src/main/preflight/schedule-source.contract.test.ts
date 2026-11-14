// @vitest-environment node
import { expect, it, vi } from "vitest";
import { createScheduleSource } from "./schedule-source";

/** Entry-status wire cases exported by the existing backend test host (`npm run test:contract:entry`). */
declare const __ENTRY_PROVIDER_CASES__: { cases: { name: string; path: string; status: number; response: string }[] };
const wire = (name: string) => __ENTRY_PROVIDER_CASES__.cases.find(c => c.name === name)!;
const me = { success: true, message: "", errors: null, data: { userId: "33333333-3333-4333-8333-333333333333", universityId: "44444444-4444-4444-8444-444444444444", fullName: "Student", email: "s@example.edu", role: "Student", mustChangePassword: false } };

function source(name: string) {
  const entry = wire(name);
  const fetch = vi.fn(async (url: string) => url.endsWith("/auth/me") ? new Response(JSON.stringify(me)) : new Response(entry.response || null, { status: entry.status }));
  return { fetch, source: createScheduleSource({ baseUrl: "https://api.example.edu/api/v1", token: async () => "token", fetch: fetch as unknown as typeof globalThis.fetch }) };
}
const scheduleOf = (name: string) => /exam-schedules\/([^/]+)\//.exec(wire(name).path)![1];

it.each(["waiting-for-open", "absent-reversed", "ready", "in-progress"])("takes the enrollment from the backend's %s entry status and permits review", async name => {
  const { source: reader, fetch } = source(name);
  const identity = await reader.read(scheduleOf(name));
  expect(identity.enrollmentId).toBe(JSON.parse(wire(name).response).data.enrollmentId);
  expect(fetch).toHaveBeenCalledWith(`https://api.example.edu/api/v1${wire(name).path}`, expect.anything());
});

it.each(["not-checked-in", "absent", "submitted", "checked-out"])("refuses review for the backend's %s entry status", async name => {
  await expect(source(name).source.read(scheduleOf(name))).rejects.toMatchObject({ reason: "ineligible" });
});

it("refuses review as ineligible (never unavailable) for an unrecognised entry state", async () => {
  const entry = wire("absent");
  const body = JSON.parse(entry.response);
  body.data = { ...body.data, state: "IdentityPending", canEnterWaitingRoom: true, canStartExam: true };
  const fetch = vi.fn(async (url: string) => url.endsWith("/auth/me") ? new Response(JSON.stringify(me)) : new Response(JSON.stringify(body), { status: 200 }));
  const reader = createScheduleSource({ baseUrl: "https://api.example.edu/api/v1", token: async () => "token", fetch: fetch as unknown as typeof globalThis.fetch });
  await expect(reader.read(scheduleOf("absent"))).rejects.toMatchObject({ reason: "ineligible" });
});

it("treats the backend's unauthenticated response as unauthorized", async () => {
  await expect(source("anonymous").source.read(scheduleOf("anonymous"))).rejects.toMatchObject({ reason: "unauthorized" });
});
