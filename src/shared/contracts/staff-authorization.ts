import { z } from "zod";
import { envelopeSchema } from "./preflight";

/**
 * Staff exit/resume contract. The student device only carries a bounded challenge to a separate
 * staff tool and a signed, short-lived authorization back. Signing keys never reside here.
 */
const id = z.string().min(1).max(128).regex(/^[a-zA-Z0-9_.:-]+$/);
const uuid = z.string().uuid();
const hex64 = z.string().regex(/^[a-f0-9]{64}$/);
export const STAFF_AUTHORIZATION_MAX_VALIDITY_MS = 600_000;
export const staffAuthorizationSchema = z.object({
  schemaVersion: z.literal(1), purpose: z.literal("staff-authorization"),
  action: z.enum(["resume", "exit"]),
  authorizationId: id, nonce: z.string().regex(/^[a-f0-9]{32,64}$/), issuer: id,
  lockdownId: uuid, attemptId: id, deviceChallenge: hex64, policyId: id,
  policyVersion: z.number().int().positive(),
  /** Suspension reasons a resume authorizes. Always empty for exit. */
  reasons: z.array(id).max(8),
  issuedAt: z.number().int().nonnegative(), expiresAt: z.number().int().nonnegative(),
}).strict();
export type StaffAuthorization = z.infer<typeof staffAuthorizationSchema>;
export const sessionStatusSchema = z.object({
  schemaVersion: z.literal(1), purpose: z.literal("exam-status"),
  examId: id, candidateId: id, attemptId: id, lockdownId: uuid, deviceChallenge: hex64, policyId: id,
  policyVersion: z.number().int().positive(), attemptState: z.enum(["Active", "Submitted", "Cancelled"]),
  /** One-use challenge issued by main in `LockdownState.statusChallenge`; evidence signed over any other value is rejected. */
  challenge: hex64,
  /** The service withdrew the protected binding for this lockdown. */
  revoked: z.boolean().optional(),
  issuedAt: z.number().int().nonnegative(), expiresAt: z.number().int().nonnegative(),
  serverTime: z.number().int().nonnegative(), deadline: z.number().int().nonnegative(),
}).strict();
export type SessionStatus = z.infer<typeof sessionStatusSchema>;

/** Failures safe to show a student or staff member. They never echo document content. */
export type StaffFailure = "invalid-state" | "invalid-authorization" | "wrong-binding" | "expired" | "replayed" | "time-uncertain" | "not-restored";

export const staffChallengeSchema = z.object({
  v: z.literal(1), lockdownId: uuid, attemptId: id, deviceChallenge: hex64, policyId: id,
  policyVersion: z.number().int().positive(), reasons: z.array(id).max(8),
}).strict();
export type StaffChallenge = z.infer<typeof staffChallengeSchema>;
const CHALLENGE_PREFIX = "LA-CHAL1.";
const TOKEN_PREFIX = "LA-STAFF1.";
export const MAX_STAFF_TOKEN_LENGTH = 2048;
const b64url = (text: string) => btoa(text).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
function fromB64url(text: string) {
  if (!/^[A-Za-z0-9_-]+$/.test(text)) throw new Error("Malformed token");
  return atob(text.replaceAll("-", "+").replaceAll("_", "/"));
}
export function encodeStaffChallenge(challenge: StaffChallenge): string {
  const { v, lockdownId, attemptId, deviceChallenge, policyId, policyVersion, reasons } = challenge;
  return CHALLENGE_PREFIX + b64url(JSON.stringify({ v, lockdownId, attemptId, deviceChallenge, policyId, policyVersion, reasons }));
}
export function decodeStaffChallenge(text: string): StaffChallenge {
  if (text.length > MAX_STAFF_TOKEN_LENGTH || !text.startsWith(CHALLENGE_PREFIX)) throw new Error("Malformed challenge");
  return staffChallengeSchema.parse(JSON.parse(fromB64url(text.slice(CHALLENGE_PREFIX.length))));
}
/** Transfer format the staff tool prints: prefix plus base64url of the signed envelope JSON. */
export function encodeStaffToken(envelope: z.infer<typeof envelopeSchema>): string {
  return TOKEN_PREFIX + b64url(JSON.stringify(envelope));
}
export function decodeStaffToken(text: string): z.infer<typeof envelopeSchema> {
  const trimmed = text.trim();
  if (trimmed.length > MAX_STAFF_TOKEN_LENGTH || !trimmed.startsWith(TOKEN_PREFIX)) throw new Error("Malformed staff token");
  return envelopeSchema.parse(JSON.parse(fromB64url(trimmed.slice(TOKEN_PREFIX.length))));
}
