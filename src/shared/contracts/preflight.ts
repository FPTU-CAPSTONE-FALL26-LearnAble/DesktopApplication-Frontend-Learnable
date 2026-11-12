import { z } from "zod";

const id = z.string().min(1).max(128).regex(/^[a-zA-Z0-9_.:-]+$/);
const list = z.array(z.string().min(1).max(256)).max(64);
export const capabilities = ["input-restrictions", "single-display", "vm-detection", "forbidden-applications", "capture-exclusion", "clipboard-clear"] as const;
/** Version 1: isolated development fixture. The policy `examId` is a fixture identity, never a backend schedule. */
export const examScopeSchema = z.object({ examId: id, candidateId: id }).strict();
/** Review of a real schedule. The renderer names only the schedule; main resolves candidate and enrollment itself. */
export const scheduleScopeSchema = z.object({ scheduleId: z.string().uuid() }).strict();
export const scopeSchema = z.union([examScopeSchema, scheduleScopeSchema]);
export const envelopeSchema = z.object({ keyId: id, payload: z.string().max(24_000), signature: z.string().regex(/^[A-Za-z0-9+/]{86}==$/) }).strict();
const policyBody = {
  purpose: z.literal("exam-policy"), policyId: id, version: z.number().int().positive().max(2147483647),
  issuedAt: z.number().int().nonnegative(), expiresAt: z.number().int().nonnegative(),
  challenge: z.string().regex(/^[a-f0-9]{64}$/), profile: z.enum(["demo", "student-owned"]),
  navigation: z.object({ app: list, resources: list, api: list, media: list, authentication: list }).strict(),
  capabilities: z.array(z.object({ id: z.enum(capabilities), required: z.boolean() }).strict()).max(capabilities.length),
  forbiddenApplications: list, approvedAssistiveTools: list,
  clipboard: z.object({ clearOnEntry: z.boolean(), allowCopy: z.boolean(), allowPaste: z.boolean(), accommodation: z.string().max(512) }).strict(),
  exit: z.object({ staffAuthorizationRequired: z.literal(true), emergencyDemoExit: z.boolean(), maxDemoSeconds: z.literal(300) }).strict(),
};
export const examPolicySchema = examScopeSchema.extend({ schemaVersion: z.literal(1), ...policyBody }).strict();
/**
 * Version 2: main's own local default policy for a real schedule. `authority: "main-local"` records that no backend signed it:
 * it is built in main from the entry status and a fixed default, and is never accepted from the renderer.
 */
export const schedulePolicySchema = scheduleScopeSchema.extend({ schemaVersion: z.literal(2), authority: z.literal("main-local"), candidateId: z.string().uuid(), enrollmentId: z.string().uuid(), ...policyBody }).strict();
export const policySchema = z.discriminatedUnion("schemaVersion", [examPolicySchema, schedulePolicySchema]);
export type Policy = z.infer<typeof policySchema>;
export type SchedulePolicy = z.infer<typeof schedulePolicySchema>;
export type PolicyScope = z.infer<typeof scopeSchema>;
export type ScheduleScope = z.infer<typeof scheduleScopeSchema>;
export type ExamScope = z.infer<typeof examScopeSchema>;
export const isScheduleScope = (scope: PolicyScope): scope is ScheduleScope => "scheduleId" in scope;
export type SignedPolicy = z.infer<typeof envelopeSchema>;
export type Capability = typeof capabilities[number];
/** `forbidden` confirms a prohibited condition; operational failure alone is not that evidence. */
export interface Observation { status: "pass" | "fail" | "unknown"; detail: string; forbidden?: boolean }
export interface PreflightResult {
  preflightId: string; policy: Policy; checks: (Observation & { id: Capability; required: boolean })[];
  ready: boolean; warnings: string[]; expiresAt: number;
}
export interface EntryResult { eligible: boolean; restrictionsEnabled: false; admissionAvailable: false; preflight: PreflightResult }
/** Why main declined a schedule review. Carries no policy: refusals contain no evidence. */
export type ScheduleRefusal = "ineligible" | "not-found" | "unauthorized" | "unavailable";
export type ScheduleReviewOutcome = { ok: true; preflight: PreflightResult } | { ok: false; reason: ScheduleRefusal };
export interface PreflightApi {
  /** Isolated development fixture only: the document must be signed by the pinned fixture key. */
  prepare(scope: ExamScope, document: SignedPolicy): Promise<PreflightResult>;
  /** Main reads the entry status itself and builds the policy. */
  prepareSchedule(scope: ScheduleScope): Promise<ScheduleReviewOutcome>;
  requestEntry(preflightId: string): Promise<EntryResult>;
}
export const PREFLIGHT_IPC = { prepare: "lockdown:prepare", prepareSchedule: "lockdown:prepare-schedule", entry: "lockdown:request-entry" } as const;
