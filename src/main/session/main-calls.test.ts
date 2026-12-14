// @vitest-environment node
import { expect, it, vi } from "vitest";
import { createSignInSession } from "./sign-in-session";
import { createScheduleSource } from "../preflight/schedule-source";
import { createAdmissionSource } from "../lockdown/admission-source";

declare const __SESSION_PROVIDER_CASES__: { cases: { name: string; status: number; response: string }[] };
declare const __ENTRY_PROVIDER_CASES__: { cases: { name: string; path: string; status: number; response: string }[] };
declare const __AUTH_PROVIDER_CASES__: { failures: { name: string; status: number; response: string }[] };
const session = (name: string) => __SESSION_PROVIDER_CASES__.cases.find(c => c.name === name)!;
const entry = __ENTRY_PROVIDER_CASES__.cases.find(c => c.name === "in-progress")!;
const expired = __AUTH_PROVIDER_CASES__.failures.find(c => c.name === "expired-me")!;
const base = "https://api.example.edu/api/v1";
const scheduleId = /exam-schedules\/([^/]+)\//.exec(entry.path)![1];
const entryData = JSON.parse(entry.response).data;
const envelope = (data: unknown) => new Response(JSON.stringify({ success: true, message: "", data, errors: null }));

/**
 * The exam service as main's sources see it. Its clock runs ahead of this computer, so it has already expired the
 * first access token that the session still believes is fresh.
 */
function examService() {
  let current = "issued-after-renewal";
  /** While true, the exam service cannot be reached for renewal; protected routes still answer. */
  const outage = { refresh: false };
  const valid = new Set(["refresh-1"]);
  const sent: string[] = [];
  const fetch = vi.fn(async (url: string, init: RequestInit) => {
    const path = url.slice(base.length);
    const authorization = new Headers(init.headers).get("Authorization");
    sent.push(`${path} ${authorization ?? ""}`.trim());
    if (path === "/auth/refresh-token") {
      if (outage.refresh) throw new TypeError("network down");
      const { refreshToken } = JSON.parse(init.body as string);
      if (!valid.delete(refreshToken)) return new Response(session("renewal-refused").response, { status: 401 });
      current = "access-2"; valid.add("refresh-2");
      const body = JSON.parse(session("renewal").response);
      body.data = { ...body.data, accessToken: "access-2", refreshToken: "refresh-2", accessTokenExpiresAt: new Date(Date.now() + 15 * 60_000).toISOString() };
      return new Response(JSON.stringify(body));
    }
    if (authorization !== `Bearer ${current}`) return new Response(expired.response || null, { status: expired.status });
    if (path === "/auth/me") return envelope({ userId: "33333333-3333-4333-8333-333333333333", universityId: "44444444-4444-4444-8444-444444444444", fullName: "Student", email: "s@example.edu", role: "Student", mustChangePassword: false });
    if (path.endsWith("/entry-status")) return new Response(entry.response, { status: entry.status });
    return new Response(null, { status: 404 });
  });
  return { fetch: fetch as unknown as typeof globalThis.fetch, sent, outage };
}

async function signedIn(service: ReturnType<typeof examService>, holdRefused?: () => boolean) {
  const vault = { value: null as string | null, read: async () => vault.value, write: async (v: string) => { vault.value = v; }, clear: async () => { vault.value = null; } };
  const s = createSignInSession({ baseUrl: base, vault, fetch: service.fetch, holdRefused });
  await s.signIn({ accessToken: "access-1", refreshToken: "refresh-1", accessTokenExpiresAt: new Date(Date.now() + 15 * 60_000).toISOString() });
  return { baseUrl: base, fetch: service.fetch, token: () => s.token(), refused: (token: string) => s.refused(token), vault };
}

it("schedule review renews a refused sign-in once and retries with the renewed token", async () => {
  const service = examService();
  const reader = createScheduleSource(await signedIn(service));
  expect(await reader.read(scheduleId)).toMatchObject({ scheduleId, enrollmentId: entryData.enrollmentId });
  expect(service.sent.filter(s => s.startsWith("/auth/refresh-token"))).toHaveLength(1);
  expect(service.sent.filter(s => s.endsWith("Bearer access-2")).length).toBeGreaterThan(0);
});

it("attempt polling renews a refused sign-in instead of reporting the student unauthorized", async () => {
  const service = examService();
  const source = createAdmissionSource({ ...await signedIn(service), retryDelayMs: 0 });
  // The schedule has no attempt in this fake; reaching "not found" proves the read went through after renewal.
  await expect(source.attempt(scheduleId)).rejects.toMatchObject({ reason: "not-found" });
  expect(service.sent.filter(s => s.startsWith("/auth/refresh-token"))).toHaveLength(1);
});

it("attempt polling reports no contact, never a refused sign-in, while renewal cannot reach the exam service", async () => {
  const service = examService();
  service.outage.refresh = true;
  const ports = await signedIn(service);
  const source = createAdmissionSource({ ...ports, retryDelayMs: 0 });
  // Unavailable is the reading the lockdown treats as no contact; unauthorized would be a refused sign-in.
  await expect(source.attempt(scheduleId)).rejects.toMatchObject({ reason: "unavailable" });
  await expect(source.attempt(scheduleId)).rejects.toMatchObject({ reason: "unavailable" });
  expect(ports.vault.value).not.toBeNull();

  // The next poll after the outage renews by itself and the read goes through.
  service.outage.refresh = false;
  await expect(source.attempt(scheduleId)).rejects.toMatchObject({ reason: "not-found" });
  expect(service.sent.filter(s => s.endsWith("Bearer access-2")).length).toBeGreaterThan(0);
});

it("attempt polling reports no contact, never a refused sign-in, while an attempt holds a refused renewal", async () => {
  const service = examService();
  const ports = await signedIn(service, () => true);
  // The exam service revoked the refresh token (deactivated, reset or revoked account).
  ports.vault.value = ports.vault.value!.replace("refresh-1", "refresh-revoked");
  const source = createAdmissionSource({ ...ports, retryDelayMs: 0 });
  await expect(source.attempt(scheduleId)).rejects.toMatchObject({ reason: "unavailable" });
  await expect(source.attempt(scheduleId)).rejects.toMatchObject({ reason: "unavailable" });
  // The refused refresh token was presented once, and the session is kept for the re-sign-in inside the exam.
  expect(service.sent.filter(s => s.startsWith("/auth/refresh-token"))).toHaveLength(1);
  expect(ports.vault.value).not.toBeNull();
});

it("identifies the student behind a freshly issued access token without touching the held session", async () => {
  const service = examService();
  const ports = await signedIn(service);
  const source = createAdmissionSource({ ...ports, retryDelayMs: 0 });
  await expect(source.identify("issued-after-renewal")).resolves.toEqual({ candidateId: "33333333-3333-4333-8333-333333333333", mustChangePassword: false });
  // A token the exam service refuses is never renewed through the session: it is not the session's token.
  await expect(source.identify("someone-elses-dead-token")).rejects.toMatchObject({ reason: "unauthorized" });
  expect(service.sent.filter(s => s.startsWith("/auth/refresh-token"))).toHaveLength(0);
});
