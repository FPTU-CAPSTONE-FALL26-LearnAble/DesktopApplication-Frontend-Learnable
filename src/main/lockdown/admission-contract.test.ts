// @vitest-environment node
import { expect, it } from "vitest";
import { anyAdmissionSchema } from "@shared/contracts/lockdown";
import { verifySignedDocument } from "../security/signed-document";

interface Case { name: string; request: Record<string, unknown> | null; response: string }
declare const __ADMISSION_PROVIDER_CASES__: { keyId: string; publicKeyPem: string; scheduleId: string; enrollmentId: string; candidateId: string; attemptId: string; cases: Case[] };
const provider = __ADMISSION_PROVIDER_CASES__;
const wire = (name: string) => provider.cases.find(c => c.name === name)!;
const keys = { [provider.keyId]: provider.publicKeyPem };
interface Binding { lockdownId: string; deviceChallenge: string; policyChallenge: string; policyId: string; policyVersion: number }

it("main verifies backend-signed admission evidence naming schedule, enrollment, candidate, attempt and lockdown", () => {
  const binding = wire("admitted").request as unknown as Binding;
  const evidence = verifySignedDocument(JSON.parse(wire("admitted").response), keys, "exam-admission", anyAdmissionSchema);
  expect(evidence).toMatchObject({ schemaVersion: 2, purpose: "exam-admission", scheduleId: provider.scheduleId, enrollmentId: provider.enrollmentId,
    candidateId: provider.candidateId, attemptId: provider.attemptId, lockdownId: binding.lockdownId, deviceChallenge: binding.deviceChallenge,
    policyChallenge: binding.policyChallenge, policyId: binding.policyId, policyVersion: binding.policyVersion });
  expect(evidence.expiresAt - evidence.issuedAt).toBeLessThanOrEqual(120_000);
  expect(evidence.deadline).toBeGreaterThan(evidence.serverTime);
});
it("retry and the read-only lookup return evidence for the same attempt and deadline", () => {
  const verified = ["admitted", "admitted-retry", "status-after-admission"].map(name => verifySignedDocument(JSON.parse(wire(name).response), keys, "exam-admission", anyAdmissionSchema));
  expect(new Set(verified.map(e => e.attemptId)).size).toBe(1);
  expect(new Set(verified.map(e => e.deadline)).size).toBe(1);
});
it("rejects tampered, wrong-purpose and untrusted backend evidence", () => {
  const envelope = JSON.parse(wire("admitted").response);
  expect(() => verifySignedDocument({ ...envelope, payload: envelope.payload.replace(provider.attemptId, crypto.randomUUID()) }, keys, "exam-admission", anyAdmissionSchema)).toThrow();
  expect(() => verifySignedDocument(envelope, keys, "exam-policy", anyAdmissionSchema)).toThrow();
  expect(() => verifySignedDocument(envelope, { other: provider.publicKeyPem }, "exam-admission", anyAdmissionSchema)).toThrow();
});
