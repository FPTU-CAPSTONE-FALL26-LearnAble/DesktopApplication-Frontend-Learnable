import { z } from "zod";
import { envelopeSchema, type SignedPolicy } from "./preflight";
import type { StaffFailure } from "./staff-authorization";
import { signInPairSchema } from "./auth";

const id = z.string().min(1).max(128).regex(/^[a-zA-Z0-9_.:-]+$/);
export const entrySchema = z.object({ requestId: z.string().uuid(), preflightId: z.string().uuid() }).strict();
export const sessionRequestSchema = z.object({ requestId: z.string().uuid(), lockdownId: z.string().uuid() }).strict();
export const signedDocumentRequestSchema = sessionRequestSchema.extend({ document: envelopeSchema }).strict();
const epoch = z.number().int().safe().nonnegative();
export const admissionSchema = z.object({
  schemaVersion: z.literal(1), purpose: z.literal("exam-admission"),
  examId: id, candidateId: id, sessionId: id, attemptId: id,
  lockdownId: z.string().uuid(), deviceChallenge: z.string().regex(/^[a-f0-9]{64}$/),
  policyChallenge: z.string().regex(/^[a-f0-9]{64}$/),
  policyId: id, policyVersion: z.number().int().positive(),
  issuedAt: z.number().int().nonnegative(), expiresAt: z.number().int().nonnegative(),
  serverTime: epoch, deadline: epoch, status: z.literal("Submitted").optional(),
}).strict();
export const submissionSchema = admissionSchema.omit({ purpose: true, serverTime: true, status: true }).extend({
  purpose: z.literal("exam-submission"), receiptId: id, status: z.literal("Submitted"),
  reason: z.enum(["Student", "Deadline"]), submittedAt: epoch, finalizedAt: epoch,
}).strict();
/** A fresh sign-in offered while the sign-in is refused during an attempt. Main checks whose it is before keeping it. */
export const signInRequestSchema = sessionRequestSchema.extend({ pair: signInPairSchema }).strict();
/**
 * Why a re-sign-in during an attempt was not kept: it signs in as another account than the admitted candidate; the
 * account must change its password first; or the exam service did not accept it.
 */
export type SignInFailure = "other-account" | "password-change-required" | "not-accepted";
/** Observations the renderer may report. They are evidence of nothing but a failed request and can never authorize a transition. */
export const uiObservationSchema = sessionRequestSchema.extend({ observation: z.enum(["service-unreachable"]) }).strict();
/** The agreed reconnection window before answering is suspended. */
export const SERVICE_GRACE_MS = 30_000;
/**
 * Admission as main holds it. Version 1 is signed fixture evidence. Version 2 is built by main itself from its own
 * authenticated reads (ADR 0006): `examId` carries the schedule and `sessionId` the attempt for consumers that predate
 * schedule admission; `scheduleId` and `enrollmentId` are explicit. The renderer can never present either.
 */
export type Admission = Omit<z.infer<typeof admissionSchema>, "schemaVersion"> & { schemaVersion: 1 | 2; scheduleId?: string; enrollmentId?: string };
/** Honest local security-logging status. Never a claim that the history is complete or tamper-proof. */
export interface SecurityLoggingStatus {
  status: "recording" | "degraded";
  /** Events known to be missing because writing failed and not yet disclosed in storage. */
  unrecordedEvents: number;
  /** Events removed by expiry, size eviction or write failure and disclosed as gaps. */
  droppedEvents: number;
  upload?: AuditUploadStatus;
}
/** Counts only; never audit contents. Present only when an ingestion client is configured. */
export interface AuditUploadStatus {
  state: "up-to-date" | "pending" | "retrying";
  acknowledgedEvents: number;
  /** Recorded locally and not yet acknowledged by the service. */
  unacknowledgedEvents: number;
  /** Removed locally before the service acknowledged them: evidence gaps, not delivered records. */
  lostBeforeUpload: number;
  /** Refused by the service or not attributable to a lockdown, so never delivered. */
  undeliverableEvents: number;
}
export interface LockdownState {
  phase: "Idle" | "Pre-flight" | "Arming" | "Admitting" | "Active" | "Suspended" | "Releasing" | "Released";
  sequence: number; lockdownId: string | null; deviceChallenge: string | null; policyChallenge: string | null;
  examId: string | null; candidateId: string | null; policyId: string | null; policyVersion: number | null;
  demoDeadline: number | null; admission: Admission | null; canAnswer: boolean; reason: string | null;
  /** Every concurrent reason answering is suspended. `reason` is the first. */
  suspensions: string[];
  /** Policy-listed forbidden applications currently verified as running. Never other applications. */
  detectedApplications: string[];
  /** Bounded challenge a staff tool signs against; present only while admitted and restricted. */
  staffChallenge: string | null;
  /** Exam-service reachability as measured by verified signed status, not by browser online flags. */
  connectivity: "connected" | "interrupted" | "disconnected";
  /** Main-owned one-use challenge the next signed session status must carry. Present only while admitted and restricted. */
  statusChallenge: string | null;
  /** Wall-clock time when the reconnection window ends; present only while the connection is interrupted. */
  graceEndsAt: number | null;
  /** Absent when no local audit is configured. */
  securityLogging?: SecurityLoggingStatus;
}
export type LockdownResult = { ok: true; state: LockdownState } | { ok: false; error: "DENIED" | "UNAVAILABLE"; retryable: boolean; detail?: StaffFailure | SignInFailure };
export interface LockdownApi {
  getState(): Promise<LockdownState>;
  requestEntry(request: z.infer<typeof entrySchema>): Promise<LockdownResult>;
  presentAdmission(request: z.infer<typeof sessionRequestSchema> & { document: SignedPolicy }): Promise<LockdownResult>;
  presentSubmission(request: z.infer<typeof signedDocumentRequestSchema>): Promise<LockdownResult>;
  presentSessionStatus(request: z.infer<typeof signedDocumentRequestSchema>): Promise<LockdownResult>;
  reportObservation(request: z.infer<typeof uiObservationSchema>): Promise<LockdownResult>;
  requestResume(request: z.infer<typeof signedDocumentRequestSchema>): Promise<LockdownResult>;
  requestStaffExit(request: z.infer<typeof signedDocumentRequestSchema>): Promise<LockdownResult>;
  admissionFailed(request: z.infer<typeof sessionRequestSchema>): Promise<LockdownResult>;
  /** Main re-reads the admitted attempt itself and accepts only the same attempt, with an unchanged or later deadline. */
  reconcileAttempt(request: z.infer<typeof sessionRequestSchema>): Promise<LockdownResult>;
  /**
   * Asks main to fetch the attempt's persisted receipt itself and release if it matches the admission. The request
   * carries no receipt: anything the renderer could relay is ignored by construction.
   */
  confirmSubmission(request: z.infer<typeof sessionRequestSchema>): Promise<LockdownResult>;
  emergencyExit(request: z.infer<typeof sessionRequestSchema>): Promise<LockdownResult>;
  /**
   * While the sign-in is refused during an attempt: offers a freshly issued sign-in. Main keeps it only when it signs
   * in as the admitted candidate, then clears that reason alone and re-reads the same attempt.
   */
  resumeSignIn(request: z.infer<typeof signInRequestSchema>): Promise<LockdownResult>;
  onState(listener: (state: LockdownState) => void): () => void;
}
export const LOCKDOWN_IPC = { state: "lockdown:get-state", entry: "lockdown:enter", admission: "lockdown:present-admission", submission: "lockdown:present-submission", failed: "lockdown:admission-failed", reconcile: "lockdown:reconcile-attempt", confirmSubmission: "lockdown:confirm-submission", status: "lockdown:present-session-status", observation: "lockdown:report-observation", resume: "lockdown:request-resume", staffExit: "lockdown:request-staff-exit", exit: "lockdown:emergency-exit", signIn: "lockdown:resume-sign-in", subscribe: "lockdown:subscribe", unsubscribe: "lockdown:unsubscribe", changed: "lockdown:state" } as const;
