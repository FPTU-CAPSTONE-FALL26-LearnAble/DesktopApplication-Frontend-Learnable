import type { Admission, LockdownApi } from "@shared/contracts/lockdown";
import { StartRefused, startRefusalOf } from "@shared/domain/start-refusal";

/** A schedule admission has no signed receipt to broker: main fetches the persisted receipt itself and decides. */
export async function verifyProtectedSubmission(admission: Admission, signal: AbortSignal, api = window.learnable?.lockdown) {
  if (!api) throw new Error("Desktop bridge unavailable");
  signal.throwIfAborted();
  const confirmed = await api.confirmSubmission({ requestId: crypto.randomUUID(), lockdownId: admission.lockdownId });
  if (!confirmed.ok || confirmed.state.reason !== "verified-submission") throw new Error("Submission receipt not confirmed");
}

/**
 * Admission for a real schedule. The renderer only asks main to enter; main arms the controls, makes the authenticated
 * calls, builds the admission record and returns the resulting state. There is no evidence to broker or present here.
 */
export async function admitSchedule(preflightId: string, scheduleId: string, api: LockdownApi = window.learnable!.lockdown) {
  if (!api) throw new Error("Protected desktop bridge required");
  const entry = await api.requestEntry({ requestId: crypto.randomUUID(), preflightId });
  // Main released the restrictions because the exam service refused the start for a stable reason.
  const refusal = entry.ok && entry.state.phase === "Released" ? startRefusalOf(entry.state.reason) : null;
  if (refusal) throw new StartRefused(refusal);
  const admission = entry.ok && ["Active", "Suspended"].includes(entry.state.phase) ? entry.state.admission : null;
  if (!admission || admission.scheduleId !== scheduleId) throw new Error("Admission unconfirmed. Restrictions released. Reconcile the same attempt; do not create another attempt.");
  return admission;
}
