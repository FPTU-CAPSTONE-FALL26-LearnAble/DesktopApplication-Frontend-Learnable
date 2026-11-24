import { useId } from "react";
import type { AuditUploadStatus, LockdownState } from "@shared/contracts/lockdown";

const reasonText: Record<string, string> = {
  "forbidden-process-detected": "A forbidden application is running. Your answers are untouched; closing it alone does not resume the exam.",
  "process-inspection-unavailable": "Forbidden applications could not be checked, so answering is paused until the check works again.",
  "required-window-control-failed": "A required exam window control stopped working.",
  "required-input-control-failed": "The keyboard controls that restrict switching applications stopped working. Your answers are untouched. Answering resumes automatically once they work again; no staff action is needed for this reason alone.",
  "service-disconnected": "The exam service could not be reached for 30 seconds. Your answers are saved on this device. Answering resumes automatically once the service is verified again; no staff action is needed for this reason alone.",
  "deadline-expired": "The exam time has ended.",
  "submission-reconciliation": "The exam is already submitted and is being confirmed.",
  "sign-in-refused": "The exam service ended your sign-in. Sign in again below with the same account to continue; no staff action is needed for this reason alone.",
};
const GENERIC_REASON = "A required exam condition changed.";
const REASSURANCE = "Your answers are saved and the exam clock keeps running to the original deadline.";
// Reasons the student clears by fixing the problem and using emergency recovery or a restart (ADR 0009).
// Lost keyboard controls resume by themselves once the controls hold again.
const securityReasons = new Set(["forbidden-process-detected", "process-inspection-unavailable", "required-window-control-failed"]);

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
/** Counts only. Never implies the service holds a complete record, and never ties answering or leaving to delivery. */
function uploadText(u: AuditUploadStatus): string {
  const parts = [u.acknowledgedEvents > 0 ? `${plural(u.acknowledgedEvents, "security event has", "security events have")} been received by the exam service.` : "No security events have been confirmed by the exam service yet."];
  if (u.unacknowledgedEvents > 0) parts.push(u.state === "retrying" ? `${plural(u.unacknowledgedEvents, "event is", "events are")} waiting to be sent and will be retried. Your answers, saving, and leaving the exam are not affected.` : `${plural(u.unacknowledgedEvents, "event is", "events are")} waiting to be sent.`);
  if (u.lostBeforeUpload > 0) parts.push(`${plural(u.lostBeforeUpload, "event was", "events were")} removed from this device before they were sent.`);
  if (u.undeliverableEvents > 0) parts.push(`${plural(u.undeliverableEvents, "event", "events")} could not be delivered.`);
  if (u.lostBeforeUpload > 0 || u.undeliverableEvents > 0) parts.push("The record held by the service is not a complete record.");
  return parts.join(" ");
}

/**
 * Without an uploader (every production build, ADR 0011) nothing leaves this computer, and the copy says so. Only the
 * development fixture's uploader reports delivery, and then its own status line speaks instead.
 */
function localOnly(logging: NonNullable<LockdownState["securityLogging"]>): string {
  return logging.upload ? "" : " Events are recorded on this computer and have not been received by the exam service.";
}

/** Explains why answering is suspended and how the student recovers. There is no staff authorization (ADR 0009). */
export function SuspensionPanel({ state }: { state: LockdownState }) {
  const field = useId();
  if (state.phase !== "Suspended" || !state.lockdownId) return null;
  const reasons = state.suspensions.length ? state.suspensions : state.reason ? [state.reason] : [];
  // A refused sign-in on its own is explained, and announced, by the re-sign-in prompt.
  if (reasons.every(reason => reason === "sign-in-refused")) return null;
  const canResume = reasons.some(reason => securityReasons.has(reason));
  const reasonKey = [...reasons].sort().join("|");
  return <section aria-labelledby={`${field}-title`} className="border-b border-red-700 bg-red-50 px-4 py-3 text-xl text-slate-950">
    {/* One alert says what happened, why, and that work is safe, with no hidden copy to be read twice. It is keyed by
        the set of reasons, so it is spoken again only when that set changes, not on every state update. */}
    <div key={reasonKey} role="alert">
      <h2 id={`${field}-title`} className="font-semibold">Answering is suspended</h2>
      <ul className="list-disc pl-6">{reasons.map(reason => <li key={reason}>{reasonText[reason] ?? GENERIC_REASON}</li>)}</ul>
      <p className="max-w-prose">{REASSURANCE}</p>
    </div>
    {reasons.includes("forbidden-process-detected") && state.detectedApplications.length > 0 && <p className="max-w-prose font-medium">Close {state.detectedApplications.join(", ")} yourself. The exam app will not close it for you, and your other applications are left alone.</p>}
    {canResume && <p className="max-w-prose font-medium">Staff cannot resume this session from here. Resolve the problem described above, then use emergency recovery or restart the app. Your saved answers and the original deadline are kept, and the app re-reads your attempt from the exam service before you can answer again.</p>}
    {state.securityLogging && <p className="max-w-prose text-base" data-testid="security-logging">{state.securityLogging.status === "degraded"
      ? `Security logging on this computer is degraded: ${state.securityLogging.unrecordedEvents} recent security event${state.securityLogging.unrecordedEvents === 1 ? " was" : "s were"} not saved.${localOnly(state.securityLogging)} Your answers are not affected.`
      : state.securityLogging.droppedEvents > 0
        ? `Security logging is on.${localOnly(state.securityLogging)} Older local events (${state.securityLogging.droppedEvents}) were removed to respect the local size and age limits, so this computer's log is not a complete history.`
        : `Security logging is on.${localOnly(state.securityLogging)} The local log is private to this computer, limited in size and age, and can be changed by an administrator.`}</p>}
    {state.securityLogging?.upload && <p role="status" className="max-w-prose text-base" data-testid="security-upload">{uploadText(state.securityLogging.upload)}</p>}
    <p className="max-w-prose text-base">Emergency recovery ends restrictions but does not submit the exam. In a demo, Ctrl+Alt+Shift+F12 or the emergency button ends them at once.</p>
  </section>;
}
