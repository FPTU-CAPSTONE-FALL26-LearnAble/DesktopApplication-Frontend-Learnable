import { randomBytes, randomUUID } from "node:crypto";
import { capabilities, examPolicySchema, examScopeSchema, scheduleScopeSchema, type Capability, type Observation, type Policy, type PreflightResult, type SchedulePolicy, type ScheduleReviewOutcome } from "@shared/contracts/preflight";

import { verifySignedDocument } from "../security/signed-document";
import { ScheduleRefused, type ScheduleIdentity, type ScheduleSource } from "./schedule-source";

const LOCAL_POLICY_LIFETIME_MS = 300_000;
const REQUIRED_LOCALLY: readonly Capability[] = ["input-restrictions", "single-display", "forbidden-applications", "clipboard-clear"];

/** Fixed default for a real schedule until an institution supplies rules. Main's own data: never backend-signed, never renderer-supplied. */
export function defaultSchedulePolicy(identity: ScheduleIdentity, now: number, profile: "demo" | "student-owned" = "student-owned", apiRules: readonly string[] = []): SchedulePolicy {
  return {
    schemaVersion: 2, authority: "main-local", purpose: "exam-policy", policyId: "local-default", version: 1,
    scheduleId: identity.scheduleId, enrollmentId: identity.enrollmentId, candidateId: identity.candidateId,
    issuedAt: now, expiresAt: now + LOCAL_POLICY_LIFETIME_MS, challenge: randomBytes(32).toString("hex"), profile,
    navigation: { app: [], resources: [], api: [...apiRules], media: [], authentication: [] },
    capabilities: capabilities.map(id => ({ id, required: REQUIRED_LOCALLY.includes(id) })),
    forbiddenApplications: [], approvedAssistiveTools: [],
    clipboard: { clearOnEntry: true, allowCopy: false, allowPaste: false, accommodation: "" },
    exit: { staffAuthorizationRequired: true, emergencyDemoExit: profile === "demo", maxDemoSeconds: 300 },
  };
}

export function createPreflight(ports: {
  keys: Readonly<Record<string, string>>; now(): number;
  observe(policy: Policy): Promise<Partial<Record<Capability, Observation>>>;
  /** Reads the existing backend entry status for a real schedule. Absent in fixture-only builds. */
  schedule?: ScheduleSource;
  /** Profile of the local default policy. Only the isolated demo profile can arm restrictions; production leaves this unset. */
  scheduleProfile?: "demo" | "student-owned";
  /** Approved API navigation prefixes for the local schedule policy (built by main from the validated API root). */
  scheduleApiRules?: readonly string[];
}) {
  let current: { result: PreflightResult; consumed: boolean } | undefined;
  let generation = 0;
  const usedChallenges = new Map<string, number>();
  /** Only the isolated fixture exam is signed. A signed document can never describe a real schedule. */
  function verifyPolicy(scope: unknown, input: unknown): Policy {
    const requested = examScopeSchema.parse(scope);
    const policy = verifySignedDocument(input, ports.keys, "exam-policy", examPolicySchema);
    const now = ports.now();
    if (policy.examId !== requested.examId || policy.candidateId !== requested.candidateId || policy.issuedAt > now || policy.expiresAt <= now || policy.expiresAt <= policy.issuedAt || policy.expiresAt - policy.issuedAt > 300000) throw new Error("Invalid policy scope, encoding or validity");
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
  /** Install an evaluated pre-flight as the only live one; a newer or failed request supersedes it. */
  async function install(policy: Policy, requestGeneration: number) {
    const result = await evaluate(policy, randomUUID());
    if (requestGeneration !== generation || ports.now() >= policy.expiresAt) throw new Error("Superseded or expired pre-flight");
    current = { result, consumed: false };
    return structuredClone(result);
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
      return install(policy, requestGeneration);
    },
    /** Review a real schedule: main reads the entry status and builds its own local policy. The renderer supplies only the schedule. */
    async prepareSchedule(scope: unknown): Promise<ScheduleReviewOutcome> {
      const requested = scheduleScopeSchema.parse(scope);
      current = undefined;
      const requestGeneration = ++generation;
      try {
        if (!ports.schedule) return { ok: false, reason: "unavailable" };
        const identity = await ports.schedule.read(requested.scheduleId);
        if (requestGeneration !== generation) return { ok: false, reason: "unavailable" };
        return { ok: true, preflight: await install(defaultSchedulePolicy(identity, ports.now(), ports.scheduleProfile, ports.scheduleApiRules), requestGeneration) };
      } catch (error) {
        return { ok: false, reason: error instanceof ScheduleRefused ? error.reason : "unavailable" };
      }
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
