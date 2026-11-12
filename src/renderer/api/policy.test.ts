import { afterEach, expect, it, vi } from "vitest";
import { PolicyUnavailableError, retrievePolicy } from "./policy";
import { policyResponse, policyWire } from "./policyProviderFixtures";
import { tokenStore } from "@/lib/auth/tokenStore";

afterEach(async () => { vi.unstubAllGlobals(); await tokenStore.clear(); });
const scope = () => ({ scheduleId: policyWire("ready").scheduleId, candidateId: policyWire("ready").candidateId! });

it("requests the selected schedule's policy with the bearer token and no enrollment or institution input", async () => {
  const fetcher = vi.fn().mockResolvedValue(policyResponse(policyWire("ready")));
  vi.stubGlobal("fetch", fetcher);
  await tokenStore.set("student-token");
  const envelope = await retrievePolicy(scope());
  const [url, init] = fetcher.mock.calls[0];
  expect(new URL(url, "http://localhost").pathname).toBe(`/api/v1/me/exam-schedules/${scope().scheduleId}/exam-policy`);
  expect(new URL(url, "http://localhost").search).toBe("");
  expect(init).toMatchObject({ cache: "no-store", redirect: "error", headers: { Authorization: "Bearer student-token" } });
  expect(envelope).toEqual(JSON.parse(policyWire("ready").response));
});

it.each([
  ["not-checked-in", "ineligible"],
  ["closed", "ineligible"],
  ["no-enrollment", "not-found"],
  ["unknown-schedule", "not-found"],
  ["anonymous", "unauthorized"],
  ["staff-role", "unauthorized"],
  ["signing-unavailable", "unavailable"],
] as const)("classifies the backend %s outcome as %s without exposing evidence", async (name, kind) => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(policyResponse(policyWire(name))));
  await expect(retrievePolicy(scope())).rejects.toMatchObject({ name: "PolicyUnavailableError", kind });
  await expect(retrievePolicy(scope())).rejects.toBeInstanceOf(PolicyUnavailableError);
});

it("rejects oversized or malformed bodies and unreachable services as unavailable", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("x".repeat(40_000), { status: 200 })));
  await expect(retrievePolicy(scope())).rejects.toThrow();
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("{}", { status: 200 })));
  await expect(retrievePolicy(scope())).rejects.toThrow();
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("offline")));
  await expect(retrievePolicy(scope())).rejects.toMatchObject({ kind: "unavailable" });
});
