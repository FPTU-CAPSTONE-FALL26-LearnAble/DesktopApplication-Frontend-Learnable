import { z } from "zod";
import type { SignedPolicy } from "./preflight";

const id = z.string().min(1).max(128).regex(/^[a-zA-Z0-9_.:-]+$/);
export const entrySchema = z.object({ requestId: z.string().uuid(), preflightId: z.string().uuid() }).strict();
export const sessionRequestSchema = z.object({ requestId: z.string().uuid(), lockdownId: z.string().uuid() }).strict();
export const admissionRequestSchema = sessionRequestSchema.extend({ document: z.object({ keyId: id, payload: z.string().max(24000), signature: z.string().regex(/^[A-Za-z0-9+/]{86}==$/) }).strict() }).strict();
export const admissionSchema = z.object({
  schemaVersion: z.literal(1), purpose: z.literal("exam-admission"),
  examId: id, candidateId: id, sessionId: id, attemptId: id,
  lockdownId: z.string().uuid(), deviceChallenge: z.string().regex(/^[a-f0-9]{64}$/),
  policyChallenge: z.string().regex(/^[a-f0-9]{64}$/),
  policyId: id, policyVersion: z.number().int().positive(),
  issuedAt: z.number().int().nonnegative(), expiresAt: z.number().int().nonnegative(),
  serverTime: z.number().int().nonnegative(), deadline: z.number().int().nonnegative(),
}).strict();
export type Admission = z.infer<typeof admissionSchema>;
export interface LockdownState {
  phase: "Idle" | "Pre-flight" | "Arming" | "Admitting" | "Active" | "Suspended" | "Releasing" | "Released";
  sequence: number; lockdownId: string | null; deviceChallenge: string | null; policyChallenge: string | null;
  examId: string | null; candidateId: string | null; policyId: string | null; policyVersion: number | null;
  demoDeadline: number | null; admission: Admission | null; canAnswer: boolean; reason: string | null;
}
export type LockdownResult = { ok: true; state: LockdownState } | { ok: false; error: "DENIED" | "UNAVAILABLE"; retryable: boolean };
export interface LockdownApi {
  getState(): Promise<LockdownState>;
  requestEntry(request: z.infer<typeof entrySchema>): Promise<LockdownResult>;
  presentAdmission(request: z.infer<typeof sessionRequestSchema> & { document: SignedPolicy }): Promise<LockdownResult>;
  admissionFailed(request: z.infer<typeof sessionRequestSchema>): Promise<LockdownResult>;
  emergencyExit(request: z.infer<typeof sessionRequestSchema>): Promise<LockdownResult>;
  onState(listener: (state: LockdownState) => void): () => void;
}
export const LOCKDOWN_IPC = { state: "lockdown:get-state", entry: "lockdown:enter", admission: "lockdown:present-admission", failed: "lockdown:admission-failed", exit: "lockdown:emergency-exit", subscribe: "lockdown:subscribe", unsubscribe: "lockdown:unsubscribe", changed: "lockdown:state" } as const;
