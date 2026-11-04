import { envelopeSchema, type SignedPolicy } from "@shared/contracts/preflight";
import type { LockdownApi, LockdownState } from "@shared/contracts/lockdown";
import { tokenStore } from "@/lib/auth/tokenStore";

/** HTTP transports evidence; main alone decides whether it establishes admission. */
async function evidence(state: LockdownState, reconcile: boolean): Promise<SignedPolicy> {
  const fixture = import.meta.env.DEV && import.meta.env.VITE_POLICY_FIXTURE === "true";
  const endpoint = fixture ? "http://127.0.0.1:4319" : (import.meta.env.VITE_API_BASE_URL ?? "/api/v1");
  const token = fixture ? null : await tokenStore.get();
  const binding = { lockdownId: state.lockdownId, deviceChallenge: state.deviceChallenge, policyChallenge: state.policyChallenge, examId: state.examId, candidateId: state.candidateId, policyId: state.policyId, policyVersion: state.policyVersion };
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  try {
    const response = await fetch(`${endpoint}/${reconcile ? "exam-admission-status" : "exam-admission"}`, { method: "POST", cache: "no-store", redirect: "error", signal: controller.signal, headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(binding) });
    if (!response.ok || !response.body) throw new Error("Admission unavailable");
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
export async function admitProtected(preflightId: string, api: LockdownApi = window.learnable!.lockdown, transport = evidence) {
  if (!api) throw new Error("Protected desktop bridge required");
  const entry = await api.requestEntry({ requestId: crypto.randomUUID(), preflightId });
  if (!entry.ok || entry.state.phase !== "Admitting" || !entry.state.lockdownId) throw new Error("Entry blocked; recover the existing attempt before restarting the demo");
  const state = entry.state;
  try {
    let document: SignedPolicy;
    try { document = await transport(state, false); }
    catch { document = await transport(state, true); }
    const admitted = await api.presentAdmission({ requestId: crypto.randomUUID(), lockdownId: state.lockdownId!, document });
    if (!admitted.ok || !admitted.state.canAnswer || !admitted.state.admission) throw new Error("Admission evidence rejected");
    return admitted.state.admission;
  } catch {
    await api.admissionFailed({ requestId: crypto.randomUUID(), lockdownId: state.lockdownId! });
    throw new Error("Admission unconfirmed. Restrictions released. Reconcile the same attempt; do not create another attempt.");
  }
}
