import { z } from "zod";

const id = z.string().min(1).max(128).regex(/^[a-zA-Z0-9_.:-]+$/);
const list = z.array(z.string().min(1).max(256)).max(64);
export const capabilities = ["input-restrictions", "vm-detection", "forbidden-applications", "capture-exclusion", "clipboard-clear"] as const;
/** Review of a real schedule. The renderer names only the schedule; main resolves candidate and enrollment itself. */
export const scheduleScopeSchema = z.object({ scheduleId: z.string().uuid() }).strict();
const policyBody = {
  purpose: z.literal("exam-policy"), policyId: id, version: z.number().int().positive().max(2147483647),
  issuedAt: z.number().int().nonnegative(), expiresAt: z.number().int().nonnegative(),
  challenge: z.string().regex(/^[a-f0-9]{64}$/),
  navigation: z.object({ app: list, resources: list, api: list, media: list, authentication: list }).strict(),
  capabilities: z.array(z.object({ id: z.enum(capabilities), required: z.boolean() }).strict()).max(capabilities.length),
  forbiddenApplications: list, approvedAssistiveTools: list,
  clipboard: z.object({ clearOnEntry: z.boolean(), allowCopy: z.boolean(), allowPaste: z.boolean(), accommodation: z.string().max(512) }).strict(),
  exit: z.object({ staffAuthorizationRequired: z.literal(true), emergencyExit: z.literal(true) }).strict(),
};
/**
 * Main's own local default policy for a real schedule (version 2; version 1 was the retired signed fixture policy). `authority: "main-local"` records that no backend signed it:
 * it is built in main from the entry status and a fixed default, and is never accepted from the renderer.
 */
export const schedulePolicySchema = scheduleScopeSchema.extend({
  schemaVersion: z.literal(2), authority: z.literal("main-local"), candidateId: z.string().uuid(), enrollmentId: z.string().uuid(),
  /** When the schedule's shift ends, in main's wall clock. Bounds the restriction lease; absent when unknown. */
  windowEndsAt: z.number().int().nonnegative().optional(),
  ...policyBody,
}).strict();
export type SchedulePolicy = z.infer<typeof schedulePolicySchema>;
/** The only policy main holds. Kept as its own name for consumers that do not care where it came from. */
export type Policy = SchedulePolicy;
export type ScheduleScope = z.infer<typeof scheduleScopeSchema>;
export type Capability = typeof capabilities[number];
/**
 * `forbidden` confirms a prohibited condition; operational failure alone is not that evidence.
 * `detail` is main's own account, in English, for diagnostics: it is never shown. Screens word a check themselves,
 * in the student's language, from its status and, for found applications, `applications`.
 */
export interface Observation {
  status: "pass" | "fail" | "unknown"; detail: string; forbidden?: boolean;
  /** The listed applications found running, for `forbidden-applications` when it is forbidden. */
  applications?: readonly string[];
}
export interface PreflightResult {
  preflightId: string; policy: Policy; checks: (Observation & { id: Capability; required: boolean })[];
  ready: boolean; warnings: string[]; expiresAt: number;
}
export interface EntryResult { eligible: boolean; restrictionsEnabled: false; admissionAvailable: false; preflight: PreflightResult }
/** Why main declined a schedule review. Carries no policy: refusals contain no evidence. */
export type ScheduleRefusal = "ineligible" | "not-found" | "unauthorized" | "unavailable";
export type ScheduleReviewOutcome = { ok: true; preflight: PreflightResult } | { ok: false; reason: ScheduleRefusal };
export interface PreflightApi {
  /** Main reads the entry status itself and builds the policy. */
  prepareSchedule(scope: ScheduleScope): Promise<ScheduleReviewOutcome>;
  requestEntry(preflightId: string): Promise<EntryResult>;
}
export const PREFLIGHT_IPC = { prepareSchedule: "lockdown:prepare-schedule", entry: "lockdown:request-entry" } as const;
