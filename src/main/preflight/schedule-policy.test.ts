// @vitest-environment node
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { capabilities, type Observation, type PreflightResult } from "@shared/contracts/preflight";
import { createPreflight } from "./coordinator";

/** Fresh backend export (ticket 17). `npm run test:contract` regenerates it from the backend test host. */
interface PolicyCase { name: string; status: number; scheduleId: string; enrollmentId: string; candidateId: string | null; response: string }
const provider = JSON.parse(readFileSync(process.env.LEARNABLE_POLICY_CONTRACT_CASES ?? "src/renderer/test/contracts/policy.provider.json", "utf8")) as { keyId: string; publicKeyPem: string; cases: PolicyCase[] };
const fixtureKey = readFileSync("fixtures/policy-service/public.pem", "utf8");
const wire = (name: string) => provider.cases.find(c => c.name === name)!;
const envelope = (name: string) => JSON.parse(wire(name).response) as { keyId: string; payload: string; signature: string };
const scopeOf = (name: string) => ({ scheduleId: wire(name).scheduleId, candidateId: wire(name).candidateId! });
const issuedAt = (name: string) => (JSON.parse(envelope(name).payload) as { issuedAt: number }).issuedAt;
const expiresAt = (name: string) => (JSON.parse(envelope(name).payload) as { expiresAt: number }).expiresAt;

function coordinator(now: number, keys: Record<string, string> = { [provider.keyId]: provider.publicKeyPem }, observe: () => Promise<Partial<Record<typeof capabilities[number], Observation>>> = async () => ({})) {
  return createPreflight({ keys, now: () => now, observe });
}

it("accepts a backend-signed schedule policy bound to schedule, enrollment and candidate", async () => {
  const result = await coordinator(issuedAt("ready") + 1000).prepare(scopeOf("ready"), envelope("ready")) as PreflightResult;
  expect(result.policy).toMatchObject({ schemaVersion: 2, scheduleId: wire("ready").scheduleId, enrollmentId: wire("ready").enrollmentId, candidateId: wire("ready").candidateId, profile: "student-owned" });
  expect(result.expiresAt - issuedAt("ready")).toBeLessThanOrEqual(300_000);
});

it("also serves the pre-open review for a checked-in student", async () => {
  const result = await coordinator(issuedAt("waiting-for-open") + 1000).prepare(scopeOf("waiting-for-open"), envelope("waiting-for-open"));
  expect(result.policy).toMatchObject({ scheduleId: wire("waiting-for-open").scheduleId });
});

it("blocks entry while required checks are unknown and keeps optional checks as warnings", async () => {
  const result = await coordinator(issuedAt("ready") + 1000).prepare(scopeOf("ready"), envelope("ready"));
  expect(result.ready).toBe(false);
  expect(result.checks.filter(c => c.required).every(c => c.status === "unknown")).toBe(true);
  expect(result.checks.some(c => !c.required)).toBe(true);
  expect(result.warnings.length).toBe(result.checks.filter(c => !c.required).length);
});

it("becomes ready only when every required observation passes, never for optional passes alone", async () => {
  const pass = (detail: string): Observation => ({ status: "pass", detail });
  const required = async () => Object.fromEntries(["input-restrictions", "single-display", "forbidden-applications", "clipboard-clear"].map(id => [id, pass("native")]));
  const result = await coordinator(issuedAt("ready") + 1000, undefined, required).prepare(scopeOf("ready"), envelope("ready"));
  expect(result.ready).toBe(true);
  const optionalOnly = await coordinator(issuedAt("ready") + 1000, undefined, async () => ({ "vm-detection": pass("native"), "capture-exclusion": pass("native") })).prepare(scopeOf("ready"), envelope("ready"));
  expect(optionalOnly.ready).toBe(false);
});

it("keeps the review restriction-free and consumes the pre-flight once", async () => {
  const preflight = coordinator(issuedAt("ready") + 1000);
  const prepared = await preflight.prepare(scopeOf("ready"), envelope("ready"));
  expect(await preflight.requestEntry(prepared.preflightId)).toMatchObject({ eligible: false, restrictionsEnabled: false, admissionAvailable: false });
  await expect(preflight.requestEntry(prepared.preflightId)).rejects.toThrow();
});

it.each([
  ["another schedule", () => ({ ...scopeOf("ready"), scheduleId: "00000000-0000-4000-8000-000000000001" })],
  ["another candidate", () => ({ ...scopeOf("ready"), candidateId: "00000000-0000-4000-8000-000000000002" })],
  ["the demo exam scope", () => ({ examId: wire("ready").scheduleId, candidateId: wire("ready").candidateId! })],
])("denies a signed policy requested for %s", async (_name, scope) => {
  await expect(coordinator(issuedAt("ready") + 1000).prepare(scope(), envelope("ready"))).rejects.toThrow();
});

it("denies expired and not-yet-valid policies", async () => {
  await expect(coordinator(expiresAt("ready") + 1).prepare(scopeOf("ready"), envelope("ready"))).rejects.toThrow();
  await expect(coordinator(issuedAt("ready") - 1).prepare(scopeOf("ready"), envelope("ready"))).rejects.toThrow();
});

it("denies a policy that expires while observations run", async () => {
  let now = issuedAt("ready") + 1000;
  const preflight = createPreflight({ keys: { [provider.keyId]: provider.publicKeyPem }, now: () => now, observe: async () => { now = expiresAt("ready") + 1; return {}; } });
  await expect(preflight.prepare(scopeOf("ready"), envelope("ready"))).rejects.toThrow();
});

it("denies tampering and an unpinned or fixture trust root", async () => {
  const at = issuedAt("ready") + 1000;
  const tampered = { ...envelope("ready"), payload: envelope("ready").payload.replace(wire("ready").enrollmentId, "00000000-0000-4000-8000-000000000003") };
  await expect(coordinator(at).prepare(scopeOf("ready"), tampered)).rejects.toThrow();
  await expect(coordinator(at, {}).prepare(scopeOf("ready"), envelope("ready"))).rejects.toThrow();
  // Production and fixture trust are separate: the fixture key cannot validate backend signatures, even under the backend's key id.
  await expect(coordinator(at, { [provider.keyId]: fixtureKey }).prepare(scopeOf("ready"), envelope("ready"))).rejects.toThrow();
  await expect(coordinator(at, { fixture: provider.publicKeyPem }).prepare(scopeOf("ready"), envelope("ready"))).rejects.toThrow();
});

it("never shares evidence for ineligible or unavailable outcomes", () => {
  for (const name of ["not-checked-in", "closed", "no-enrollment", "signing-unavailable", "anonymous"]) {
    expect(wire(name).status).toBeGreaterThanOrEqual(400);
    expect(wire(name).response).not.toContain("signature");
  }
});
