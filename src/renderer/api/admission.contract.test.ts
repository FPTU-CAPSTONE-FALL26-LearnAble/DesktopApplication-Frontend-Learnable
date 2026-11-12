import { afterEach, expect, it, vi } from "vitest";
import type { LockdownState } from "@shared/contracts/lockdown";
import { requestScheduleEvidence } from "./admission";

interface Case { name: string; method: string; path: string; status: number; lockdownId: string | null; binding: Binding | null; request: Record<string, unknown> | null; response: string }
interface Binding { lockdownId: string; deviceChallenge: string; policyChallenge: string; policyId: string; policyVersion: number }
declare const __ADMISSION_PROVIDER_CASES__: { keyId: string; publicKeyPem: string; scheduleId: string; enrollmentId: string; candidateId: string; attemptId: string; cases: Case[] };
const provider = __ADMISSION_PROVIDER_CASES__;
const wire = (name: string) => provider.cases.find(c => c.name === name)!;
afterEach(() => vi.unstubAllGlobals());
it.each(["admitted", "status-before-admission", "status-after-admission", "changed-payload", "challenge-reuse"])("sends the %s request on the route and body shape the backend accepts", async name => {
  const c = wire(name);
  const fetcher = vi.fn().mockImplementation(async () => new Response(c.response, { status: c.status }));
  vi.stubGlobal("fetch", fetcher);
  const b = c.request as unknown as Binding;
  const state = { lockdownId: b.lockdownId, deviceChallenge: b.deviceChallenge, policyChallenge: b.policyChallenge, policyId: b.policyId, policyVersion: b.policyVersion } as LockdownState;
  await requestScheduleEvidence(provider.scheduleId, c.path.endsWith("-status"), state).catch(() => {});
  const [url, init] = fetcher.mock.calls[0];
  expect(url).toBe(`/api/v1${c.path}`);
  expect(JSON.parse(init.body)).toEqual(c.request);
});
it("records the gate decisions the desktop relies on: no ordinary start and no snapshot without a binding", () => {
  expect(wire("start-refused").status).toBe(403);
  expect(JSON.parse(wire("start-refused").response).errors[0]).toBe("PROTECTED_ADMISSION_REQUIRED");
  expect(wire("snapshot-without-binding").status).toBe(403);
  expect(wire("snapshot").status).toBe(200);
  expect(wire("snapshot").lockdownId).toBe((wire("admitted").request as unknown as Binding).lockdownId);
  expect(wire("status-before-admission").status).toBe(404);
});
