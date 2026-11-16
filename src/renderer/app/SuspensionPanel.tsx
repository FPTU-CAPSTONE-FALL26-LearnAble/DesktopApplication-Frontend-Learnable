import { useEffect, useId, useRef, useState } from "react";
import type { AuditUploadStatus, LockdownApi, LockdownResult, LockdownState } from "@shared/contracts/lockdown";
import { decodeStaffToken, MAX_STAFF_TOKEN_LENGTH, type StaffFailure } from "@shared/contracts/staff-authorization";
import { refreshServiceTime } from "@/api/admission";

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
const failureText: Record<StaffFailure, string> = {
  "invalid-state": "Staff authorization is not available in the current state.",
  "invalid-authorization": "That code is not a valid staff authorization for this device.",
  "wrong-binding": "That authorization was issued for a different exam session, purpose or condition.",
  expired: "That authorization has expired or is not yet valid. Ask staff for a new one.",
  replayed: "That authorization was already used. Ask staff for a new one.",
  "time-uncertain": "Trusted time is uncertain. Refresh service time, then present the code again.",
  "not-restored": "The device is not ready yet. Resolve the problem described above, then try again.",
};
const GENERIC_REASON = "A required exam condition changed.";
const REASSURANCE = "Your answers are saved and the exam clock keeps running to the original deadline.";
// Reasons only a staff code clears. Lost keyboard controls resume by themselves once the controls hold again.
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

/** Explains why answering is suspended and takes a staff-signed code to resume or end restrictions. */
export function SuspensionPanel({ state, api = window.learnable?.lockdown }: { state: LockdownState; api?: LockdownApi }) {
  const [token, setToken] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: "status" | "alert"; text: string }>();
  const [timeUncertain, setTimeUncertain] = useState(false);
  const field = useId();
  const challengeField = useId();
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  if (state.phase === "Released" && state.reason === "staff-exit") {
    return <section aria-label="Staff exit" className="border-b border-amber-500 bg-amber-50 px-4 py-3 text-xl text-slate-950">
      <p role="status">Staff ended exam restrictions. This exam was not submitted. Your saved answers and the original deadline are kept. Recover the same attempt before editing again.</p>
    </section>;
  }
  if (state.phase !== "Suspended" || !state.lockdownId) return null;
  const lockdownId = state.lockdownId;
  const reasons = state.suspensions.length ? state.suspensions : state.reason ? [state.reason] : [];
  // A refused sign-in on its own is explained, and announced, by the re-sign-in prompt.
  if (reasons.every(reason => reason === "sign-in-refused")) return null;
  const canResume = reasons.some(reason => securityReasons.has(reason));
  const reasonKey = [...reasons].sort().join("|");
  async function submit(action: "resume" | "exit") {
    if (!api) return;
    let document;
    try { document = decodeStaffToken(token); }
    catch { setMessage({ kind: "alert", text: failureText["invalid-authorization"] }); return; }
    setBusy(true); setMessage(undefined);
    let result: LockdownResult;
    try {
      const request = { requestId: crypto.randomUUID(), lockdownId, document };
      result = await (action === "resume" ? api.requestResume(request) : api.requestStaffExit(request));
    } catch { result = { ok: false, error: "UNAVAILABLE", retryable: true }; }
    if (!mounted.current) return;
    setBusy(false);
    if (result.ok) {
      setToken(""); setTimeUncertain(false);
      setMessage({ kind: "status", text: action === "exit" ? "Staff exit accepted. Restrictions ended. The exam was not submitted."
        : result.state.phase === "Active" ? "Staff resume accepted. You can continue answering. The original deadline still applies."
          : "Staff resume accepted for the authorized reasons. Answering stays suspended for the remaining reasons." });
    } else {
      setTimeUncertain(result.detail === "time-uncertain");
      setMessage({ kind: "alert", text: result.detail && result.detail in failureText ? failureText[result.detail as StaffFailure] : "Staff authorization could not be checked. Try again or use emergency recovery." });
    }
  }
  async function refresh() {
    setBusy(true);
    try { await refreshServiceTime(state); if (mounted.current) { setTimeUncertain(false); setMessage({ kind: "status", text: "Service time refreshed. Present the staff authorization again." }); } }
    catch { if (mounted.current) setMessage({ kind: "alert", text: "Service time could not be refreshed. Check the connection and try again." }); }
    finally { if (mounted.current) setBusy(false); }
  }
  return <section aria-labelledby={`${field}-title`} className="border-b border-red-700 bg-red-50 px-4 py-3 text-xl text-slate-950">
    {/* One alert says what happened, why, and that work is safe, with no hidden copy to be read twice. It is keyed by
        the set of reasons, so it is spoken again only when that set changes, not on every state update. */}
    <div key={reasonKey} role="alert">
      <h2 id={`${field}-title`} className="font-semibold">Answering is suspended</h2>
      <ul className="list-disc pl-6">{reasons.map(reason => <li key={reason}>{reasonText[reason] ?? GENERIC_REASON}</li>)}</ul>
      <p className="max-w-prose">{REASSURANCE}</p>
    </div>
    {reasons.includes("forbidden-process-detected") && state.detectedApplications.length > 0 && <p className="max-w-prose font-medium">Close {state.detectedApplications.join(", ")} yourself. The exam app will not close it for you, and your other applications are left alone.</p>}
    {canResume && state.staffChallenge && <p className="max-w-prose">Fix the problem, then ask staff to resume your exam. Staff need the challenge code below on their own device.</p>}
    {state.staffChallenge && <>
      <label htmlFor={challengeField} className="block font-medium">Staff challenge code</label>
      <textarea id={challengeField} readOnly rows={3} value={state.staffChallenge} className="w-full max-w-prose rounded border border-current bg-white p-2 font-mono text-base" onFocus={event => event.currentTarget.select()} />
    </>}
    {!state.staffChallenge ? (canResume && <p className="max-w-prose font-medium">Staff cannot resume this session from here. Resolve the problem described above, then use emergency recovery or restart the app. Your saved answers and the original deadline are kept, and the app re-reads your attempt from the exam service before you can answer again.</p>) : <>
    <label htmlFor={field} className="mt-3 block font-medium">Staff authorization code</label>
    <textarea id={field} rows={3} maxLength={MAX_STAFF_TOKEN_LENGTH} value={token} onChange={event => setToken(event.target.value)} autoComplete="off" spellCheck={false} className="w-full max-w-prose rounded border border-current bg-white p-2 font-mono text-base" />
    <div className="mt-2 flex flex-wrap gap-2">
      <button type="button" className="min-h-10 rounded bg-slate-900 px-4 text-lg font-semibold text-white disabled:opacity-60" disabled={busy || !token.trim() || !canResume} onClick={() => void submit("resume")}>Resume answering</button>
      <button type="button" className="min-h-10 rounded border border-current px-4 text-lg disabled:opacity-60" disabled={busy || !token.trim()} onClick={() => void submit("exit")}>End restrictions (staff exit)</button>
      {timeUncertain && <button type="button" className="min-h-10 rounded border border-current px-4 text-lg disabled:opacity-60" disabled={busy} onClick={() => void refresh()}>Refresh service time</button>}
    </div></>}
    {state.securityLogging && <p className="max-w-prose text-base" data-testid="security-logging">{state.securityLogging.status === "degraded"
      ? `Security logging on this computer is degraded: ${state.securityLogging.unrecordedEvents} recent security event${state.securityLogging.unrecordedEvents === 1 ? " was" : "s were"} not saved.${localOnly(state.securityLogging)} Your answers are not affected.`
      : state.securityLogging.droppedEvents > 0
        ? `Security logging is on.${localOnly(state.securityLogging)} Older local events (${state.securityLogging.droppedEvents}) were removed to respect the local size and age limits, so this computer's log is not a complete history.`
        : `Security logging is on.${localOnly(state.securityLogging)} The local log is private to this computer, limited in size and age, and can be changed by an administrator.`}</p>}
    {state.securityLogging?.upload && <p role="status" className="max-w-prose text-base" data-testid="security-upload">{uploadText(state.securityLogging.upload)}</p>}
    {message && <p role={message.kind === "alert" ? "alert" : "status"} className="max-w-prose">{message.text}</p>}
    <p className="max-w-prose text-base">Staff exit ends restrictions but does not submit the exam. In a demo, Ctrl+Alt+Shift+F12 or the emergency button still works without a code.</p>
  </section>;
}
