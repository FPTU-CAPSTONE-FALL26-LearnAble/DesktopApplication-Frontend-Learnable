import { randomUUID } from "node:crypto";
import { capabilities, policySchema, scopeSchema, type Capability, type Observation, type Policy, type PreflightResult } from "@shared/contracts/preflight";

import { verifySignedDocument } from "../security/signed-document";

export function createPreflight(ports: {
  keys: Readonly<Record<string, string>>; now(): number;
  observe(policy: Policy): Promise<Partial<Record<Capability, Observation>>>;
}) {
  let current: { result: PreflightResult; consumed: boolean } | undefined;
  let generation = 0;
  const usedChallenges = new Map<string, number>();
  function verifyPolicy(scope: unknown, input: unknown): Policy {
    const requested = scopeSchema.parse(scope);
    const policy = verifySignedDocument(input, ports.keys, "exam-policy", policySchema);
    const now = ports.now();
    // A policy only answers the kind of scope that requested it: a fixture exam policy never satisfies a schedule request, nor the reverse.
    const sameTarget = policy.schemaVersion === 2 ? "scheduleId" in requested && policy.scheduleId.toLowerCase() === requested.scheduleId.toLowerCase()
      : "examId" in requested && policy.examId === requested.examId;
    if (!sameTarget || policy.candidateId !== requested.candidateId || policy.issuedAt > now || policy.expiresAt <= now || policy.expiresAt <= policy.issuedAt || policy.expiresAt - policy.issuedAt > 300000) throw new Error("Invalid policy scope, encoding or validity");
    if (policy.capabilities.length !== capabilities.length || new Set(policy.capabilities.map(c => c.id)).size !== capabilities.length) throw new Error("Missing or duplicate capabilities");
    if (policy.profile === "demo" && !policy.exit.emergencyDemoExit) throw new Error("Demo recovery required");
    return policy;
  }
  async function evaluate(policy: Policy, preflightId: string): Promise<PreflightResult> {
    const observations = await ports.observe(policy);
    const checks = policy.capabilities.map(c => {
      const observation = observations[c.id] ?? { status: "unknown" as const, detail: "Unavailable: not implemented. Coverage has not been verified." };
      const forbidden = observation.forbidden === true;
      return { ...c, ...observation, forbidden };
    });
    return { preflightId, policy, checks, ready: checks.every(c => !c.forbidden && (!c.required || c.status === "pass")), warnings: checks.filter(c => !c.required && c.status !== "pass").map(c => `${c.id}: ${c.status} — reduced protection`), expiresAt: policy.expiresAt };
  }
  return {
    /** Re-observe readiness for an already verified policy without consuming a pre-flight. */
    async recheck(policy: Policy) { return (await evaluate(policy, "recheck")).ready; },
    async prepare(scope: unknown, input: unknown) {
      // Invalid or failed refreshes cannot leave stale readiness available.
      current = undefined;
      const requestGeneration = ++generation;
      const policy = verifyPolicy(scope, input);
      const now = ports.now();
      for (const [challenge, expiry] of usedChallenges) if (expiry <= now) usedChallenges.delete(challenge);
      if (usedChallenges.has(policy.challenge) || usedChallenges.size >= 128) throw new Error("Used or excessive service challenges");
      usedChallenges.set(policy.challenge, policy.expiresAt);
      const result = await evaluate(policy, randomUUID());
      if (requestGeneration !== generation || ports.now() >= policy.expiresAt) throw new Error("Superseded or expired pre-flight");
      current = { result, consumed: false };
      return structuredClone(result);
    },
    async requestEntry(id: unknown) {
      const session = current;
      if (typeof id !== "string" || id.length !== 36 || !session || session.consumed || session.result.preflightId !== id || ports.now() >= session.result.expiresAt) throw new Error("Invalid, expired or consumed pre-flight");
      session.consumed = true;
      const preflight = await evaluate(session.result.policy, id);
      return { eligible: preflight.ready && ports.now() < preflight.expiresAt && current === session, restrictionsEnabled: false as const, admissionAvailable: false as const, preflight };
    },
  };
}
