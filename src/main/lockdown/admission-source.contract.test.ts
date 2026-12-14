// @vitest-environment node
import { expect, it, vi } from "vitest";
import { START_REFUSALS } from "@shared/domain/start-refusal";
import { AdmissionRefused, createAdmissionSource } from "./admission-source";

declare const __ATTEMPT_PROVIDER_CASES__: { cases: { name: string; path: string; method: string; status: number; response: string }[] };
const cases = __ATTEMPT_PROVIDER_CASES__.cases;
const wire = (name: string) => cases.find(c => c.name === name)!;
const base = "https://api.example.edu/api/v1";
const ready = JSON.parse(wire("ready-entry").response).data;
const scheduleId: string = ready.examScheduleId;
const me = { userId: "33333333-3333-4333-8333-333333333333", universityId: "55555555-5555-4555-8555-555555555555", fullName: "Student", email: "s@example.edu", role: "Student", mustChangePassword: false };

/** Replays one recorded start response through main's fetch port; reads and lookups answer as the provider did. */
function host(start: () => Response, lookups: Array<() => Response> = []) {
  const calls: string[] = [];
  const fetch = vi.fn(async (url: string, init: RequestInit) => {
    const path = url.slice(base.length);
    calls.push(`${init.method} ${path}`);
    if (path.endsWith("/entry-status")) return new Response(wire("ready-entry").response, { status: 200 });
    if (path === "/auth/me") return new Response(JSON.stringify({ success: true, message: "", data: me, errors: null }), { status: 200 });
    if (path.endsWith("/attempt") && init.method === "POST") return start();
    return lookups.shift()?.() ?? new Response(wire("absent").response, { status: 404 });
  });
  const source = createAdmissionSource({ baseUrl: base, retryDelayMs: 0, token: async () => "student-token", fetch: fetch as unknown as typeof globalThis.fetch });
  return { source, starts: () => calls.filter(c => c.startsWith("POST ")).length, lookups: () => calls.filter(c => c.startsWith("GET ") && c.endsWith("/attempt")).length };
}
const refusal = async (promise: Promise<unknown>) => (await promise.then(() => null, (e: unknown) => e)) as AdmissionRefused;

const codes = Object.keys(START_REFUSALS);

it("the provider exports one recorded refusal per start code", () => {
  expect(cases.filter(c => c.name.startsWith("start-refused-")).map(c => c.name).sort()).toEqual(codes.map(code => `start-refused-${code}`).sort());
});

it.each(codes)("refuses a recorded %s start with that code, without a lookup or a second start", async code => {
  const recorded = wire(`start-refused-${code}`);
  const h = host(() => new Response(recorded.response, { status: recorded.status }));
  const error = await refusal(h.source.admit(scheduleId));
  expect(error).toBeInstanceOf(AdmissionRefused);
  expect(error.reason).toBe(code);
  expect([h.lookups(), h.starts()]).toEqual([1, 1]);
});

it("carries nothing from a refusal body but the stable code", async () => {
  const recorded = wire("start-refused-CHECK_IN_REQUIRED");
  const error = await refusal(host(() => new Response(recorded.response, { status: 409 })).source.admit(scheduleId));
  expect(error.message).not.toContain(JSON.parse(recorded.response).message);
  expect({ ...error }).toEqual({ name: "AdmissionRefused", reason: "CHECK_IN_REQUIRED" });
});
