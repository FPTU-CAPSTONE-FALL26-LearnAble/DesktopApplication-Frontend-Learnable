import { envelopeSchema, type SignedPolicy } from "@shared/contracts/preflight";
import type { Admission, LockdownApi, LockdownState } from "@shared/contracts/lockdown";
import { z } from "zod";
import { request, setLockdownBinding } from "./client";
import { tokenStore } from "@/lib/auth/tokenStore";

export const developmentIssuer = import.meta.env.DEV && import.meta.env.VITE_POLICY_FIXTURE === "true"
  ? "http://127.0.0.1:4319" : undefined;
export function getDevelopmentAttemptScope(candidateId: string) {
  if (!developmentIssuer) throw new Error("Development issuer disabled");
  const query = new URLSearchParams({ candidateId });
  return request(`/exam-demo-attempt?${query}`, z.object({ examId: z.string().max(128).nullable() }).strict(),
    { baseUrl: developmentIssuer, token: null, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(5000) });
}

export async function resetDevelopmentAttempt(candidateId: string) {
  if (!developmentIssuer) throw new Error("Development issuer disabled");
  const response = await fetch(`${developmentIssuer}/reset-demo-attempt?${new URLSearchParams({ candidateId })}`,
    { method: "POST", cache: "no-store", redirect: "error", signal: AbortSignal.timeout(5000) });
  if (!response.ok) throw new Error("Reset failed");
}

/** The exam service gave no usable answer (network failure, timeout or a server fault), as opposed to refusing to issue evidence. */
export class ServiceUnreachableError extends Error {}
/** HTTP transports evidence; main alone decides whether it establishes admission. */
export type EvidencePath = "exam-admission" | "exam-admission-recover" | "exam-admission-status" | "exam-submission-status" | "exam-session-status"
  | `me/exam-schedules/${string}/exam-admission` | `me/exam-schedules/${string}/exam-admission-status`;
export { setLockdownBinding };
export async function requestEvidence(path: EvidencePath, binding: unknown, issuer?: string): Promise<SignedPolicy> {
  const endpoint = issuer ?? import.meta.env.VITE_API_BASE_URL ?? "/api/v1";
  const token = issuer ? null : await tokenStore.get();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  try {
    let response: Response;
    try { response = await fetch(`${endpoint}/${path}`, { method: "POST", cache: "no-store", redirect: "error", signal: controller.signal, headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(binding) }); }
    catch { throw new ServiceUnreachableError("Exam service unreachable"); }
    if (response.status >= 500) throw new ServiceUnreachableError("Exam service unavailable");
    if (!response.ok || !response.body) throw new Error("Signed evidence unavailable");
    const reader = response.body.getReader();
    const decoder = new TextDecoder("utf-8", { fatal: true });
    let bytes = 0, text = "";
    try {
      while (true) {
        const { done, value } = await reader.read(); if (done) break;
        bytes += value.byteLength; if (bytes > 32768) throw new Error("Oversized evidence");
        text += decoder.decode(value, { stream: true });
      }
      text += decoder.decode();
    } finally { await reader.cancel(); }
    return envelopeSchema.parse(JSON.parse(text));
  } finally { clearTimeout(timeout); }
}
function evidenceBinding({ lockdownId, deviceChallenge, policyChallenge, examId, candidateId, policyId, policyVersion }: LockdownState | Admission) {
  return { lockdownId, deviceChallenge, policyChallenge, examId, candidateId, policyId, policyVersion };
}
function evidence(state: LockdownState, reconcile: boolean, recover = false) {
  return requestEvidence(reconcile ? "exam-admission-status" : recover ? "exam-admission-recover" : "exam-admission", evidenceBinding(state), developmentIssuer);
}

export type ServicePoll = "verified" | "unreachable" | "rejected";
/**
 * Asks the exam service for signed status over the main-owned challenge. Reachability is what this request measured,
 * never the browser's online flag. Main alone decides whether the evidence establishes contact; a failed request is
 * reported to main only as a hint that can start an interruption notice.
 */
export async function pollServiceStatus(state: LockdownState, api = window.learnable?.lockdown, transport = requestEvidence): Promise<ServicePoll> {
  if (!api || !state.admission || !state.lockdownId || !state.statusChallenge) throw new Error("No admitted attempt");
  const { admission, lockdownId, statusChallenge } = state;
  let document: SignedPolicy;
  try { document = await transport("exam-session-status", { ...evidenceBinding(admission), attemptId: admission.attemptId, statusChallenge }, developmentIssuer); }
  catch (error) {
    if (!(error instanceof ServiceUnreachableError)) return "rejected";
    try { await api.reportObservation({ requestId: crypto.randomUUID(), lockdownId, observation: "service-unreachable" }); } catch { /* The hint is advisory; main's own window still applies. */ }
    return "unreachable";
  }
  try {
    const result = await api.presentSessionStatus({ requestId: crypto.randomUUID(), lockdownId, document });
    return result.ok ? "verified" : "rejected";
  } catch { return "rejected"; }
}

/** Fetches fresh signed service time/status for staff authorization. Main alone decides whether it re-anchors trusted time. */
export async function refreshServiceTime(state: LockdownState, api = window.learnable?.lockdown, transport = requestEvidence) {
  if (await pollServiceStatus(state, api, transport) !== "verified") throw new Error("Service status rejected");
}

export async function verifyProtectedSubmission(admission: Admission, signal: AbortSignal, demoSession: boolean,
  api = window.learnable?.lockdown, transport = requestEvidence) {
  if (!api) throw new Error("Desktop bridge unavailable");
  const document = await transport("exam-submission-status", { ...evidenceBinding(admission), attemptId: admission.attemptId },
    demoSession ? developmentIssuer : undefined);
  signal.throwIfAborted();
  const result = await api.presentSubmission({ requestId: crypto.randomUUID(), lockdownId: admission.lockdownId, document });
  if (!result.ok || result.state.reason !== "verified-submission") throw new Error("Submission evidence rejected");
}

type EvidenceSource = (state: LockdownState, reconcile: boolean) => Promise<SignedPolicy>;
async function runAdmission(preflightId: string, api: LockdownApi, source: EvidenceSource) {
  if (!api) throw new Error("Protected desktop bridge required");
  const entry = await api.requestEntry({ requestId: crypto.randomUUID(), preflightId });
  if (!entry.ok || entry.state.phase !== "Admitting" || !entry.state.lockdownId) throw new Error("Entry blocked; recover the existing attempt before restarting the demo");
  const state = entry.state;
  try {
    let document: SignedPolicy;
    // A failed or lost creation is answered by a read-only lookup of the same lockdown; creation is never repeated.
    try { document = await source(state, false); }
    catch { document = await source(state, true); }
    const admitted = await api.presentAdmission({ requestId: crypto.randomUUID(), lockdownId: state.lockdownId!, document });
    if (!admitted.ok || !admitted.state.admission || (!admitted.state.canAnswer && admitted.state.admission.status !== "Submitted")) throw new Error("Admission evidence rejected");
    return admitted.state.admission;
  } catch {
    await api.admissionFailed({ requestId: crypto.randomUUID(), lockdownId: state.lockdownId! });
    throw new Error("Admission unconfirmed. Restrictions released. Reconcile the same attempt; do not create another attempt.");
  }
}

export async function admitProtected(preflightId: string, api: LockdownApi = window.learnable!.lockdown,
  transport = evidence, recover = false) {
  return runAdmission(preflightId, api, (state, reconcile) => transport(state, reconcile, recover));
}

/** The binding main generated for this lockdown. The backend derives the candidate and enrollment from the sign-in and schedule. */
function scheduleBinding({ lockdownId, deviceChallenge, policyChallenge, policyId, policyVersion }: LockdownState) {
  return { lockdownId, deviceChallenge, policyChallenge, policyId, policyVersion };
}
export function requestScheduleEvidence(scheduleId: string, reconcile: boolean, state: LockdownState): Promise<SignedPolicy> {
  const route = `me/exam-schedules/${encodeURIComponent(scheduleId)}/exam-admission` as const;
  return requestEvidence(reconcile ? `${route}-status` as EvidencePath : route, scheduleBinding(state));
}

/**
 * Protected admission for a backend schedule. The signed evidence names the schedule, enrollment, candidate, attempt and
 * lockdown; the attempt exists on the backend before it is signed. Requests after admission carry the admitted lockdown.
 */
export async function admitScheduleProtected(preflightId: string, scheduleId: string, api: LockdownApi = window.learnable!.lockdown,
  transport: (scheduleId: string, reconcile: boolean, state: LockdownState) => Promise<SignedPolicy> = requestScheduleEvidence) {
  const admission = await runAdmission(preflightId, api, (state, reconcile) => transport(scheduleId, reconcile, state));
  // Main already bound the evidence to the verified schedule policy; this only guards a caller passing a different schedule.
  if (admission.schemaVersion !== 2 || admission.scheduleId !== scheduleId) throw new Error("Admission scope mismatch");
  setLockdownBinding(admission.lockdownId);
  return admission;
}
