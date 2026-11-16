import { useEffect, useState } from "react";
import { isScheduleScope, type PolicyScope, type PreflightApi, type PreflightResult, type ScheduleRefusal, type SignedPolicy } from "@shared/contracts/preflight";
import { retrievePolicy } from "@/api/policy";

const refusals: Record<ScheduleRefusal, string> = {
  ineligible: "You cannot review this exam right now. You must be checked in, and the exam must not be submitted or ended. Ask your invigilator if this is unexpected.",
  "not-found": "No enrollment was found for you in this exam schedule.",
  unauthorized: "Your sign-in is no longer accepted for this schedule. Sign in again.",
  unavailable: "The exam service could not be reached.",
};

/** Focus target inside an embedded panel, for a screen whose primary action leads the student to the review. */
export const PREFLIGHT_HEADING_ID = "exam-rules-review";

export function PreflightPanel({ scope, api = window.learnable?.preflight, retrieve = retrievePolicy, onEntry, embedded = false }: {
  scope: PolicyScope; api?: PreflightApi; retrieve?: (scope: Exclude<PolicyScope, { scheduleId: string }>) => Promise<SignedPolicy>;
  onEntry?: (preflight: PreflightResult) => Promise<void>;
  /** Part of another screen: one level below that screen's heading, its width and type, and no internal identifiers. */
  embedded?: boolean;
}) {
  const Title = embedded ? "h2" : "h1";
  const Section = embedded ? "h3" : "h2";
  const [result, setResult] = useState<PreflightResult>();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [acknowledged, setAcknowledged] = useState(false);
  const [consumed, setConsumed] = useState(false);
  const [now, setNow] = useState(Date.now());
  const target = isScheduleScope(scope) ? scope.scheduleId : scope.examId;
  useEffect(() => {
    setResult(undefined); setAcknowledged(false); setConsumed(false);
  }, [target]);
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(timer); }, []);
  async function prepare() {
    setBusy(true); setResult(undefined); setAcknowledged(false); setConsumed(false); setMessage("");
    try {
      if (!api) throw new Error("Desktop bridge unavailable");
      if (isScheduleScope(scope)) {
        const outcome = await api.prepareSchedule(scope);
        if (outcome.ok) setResult(outcome.preflight); else setMessage(`${refusals[outcome.reason]} Entry is blocked.`);
      } else setResult(await api.prepare(scope, await retrieve(scope)));
    } catch {
      setMessage(isScheduleScope(scope) ? "Readiness could not be checked. Entry is blocked. Check again to retry."
        : "Policy verification failed or the service is unavailable. Entry is blocked. Retrieve a fresh staff-authorized policy to retry.");
    }
    finally { setBusy(false); }
  }
  async function recheck() {
    if (!api || !result) return;
    setBusy(true); setConsumed(true);
    try {
      if (onEntry) { await onEntry(result); return; }
      const entry = await api.requestEntry(result.preflightId);
      setResult(entry.preflight);
      setMessage(entry.eligible ? "Readiness rechecked. Restrictions and exam admission are not implemented in this preview. No exam was started." : "Entry blocked by fresh readiness checks. Check again to retry.");
    } catch { setMessage("Pre-flight expired or unavailable. Entry is blocked. Check again to retry."); }
    finally { setBusy(false); }
  }
  return <section aria-labelledby={embedded ? PREFLIGHT_HEADING_ID : undefined} aria-label={embedded ? undefined : "Exam rules and readiness"}
    className={embedded ? "max-w-225 space-y-4 border-t border-border pt-6 text-base" : "mx-auto max-w-4xl space-y-4 p-6 text-lg"}>
    <Title id={embedded ? PREFLIGHT_HEADING_ID : undefined} tabIndex={embedded ? -1 : undefined}
      className={embedded ? "m-0 text-2xl/snug font-semibold outline-none" : "text-3xl/snug font-medium"}>Exam policy and readiness</Title>
    <p className="max-w-prose">Review runs outside lockdown. {embedded ? "The app confirms with the exam service that you may review this exam."
      : isScheduleScope(scope) ? `Schedule: ${scope.scheduleId}. The app confirms with the exam service that you may review it.` : `Exam: ${scope.examId}. Candidate: ${scope.candidateId}.`}</p>
    <p className="max-w-prose">{onEntry ? "Entry applies reversible fullscreen window controls before requesting signed admission. Answering remains blocked until main verifies admission." : "This preview applies no restrictions."} Existing camera, speaker and gesture checks remain separate and keep their existing meaning.</p>
    <p className="max-w-prose">Entering the exam permanently clears whatever is on your clipboard right now when policy requires it. Copy anything you need first; it cannot be restored. Windows clipboard history, cloud clipboard and global settings are not changed and are not deleted. Copy and paste accommodations follow staff policy.</p>
    <p className="max-w-prose">The exam window asks Windows to exclude it from supported screenshots and screen recording. This does not stop photographs of your screen, external cameras or unsupported tools. Print, developer tools, page source and the context menu are unavailable.</p>
    <p className="max-w-prose">The exam app shows no notifications of its own. Turn on Windows Do Not Disturb or Focus yourself before entering; the app cannot control other programs' pop-ups or system overlays.</p>
    <p className="max-w-prose">Demo recovery: visible Emergency exit demo control, Ctrl+Alt+Shift+F12 after registration is verified, and Windows security / Task Manager. The fixed maximum is five minutes. Forced recovery may lose unsaved edits and does not submit an exam.</p>
    <button type="button" className="min-h-10 rounded border px-4 font-medium" disabled={busy || !api} onClick={() => void prepare()}>{isScheduleScope(scope) ? "Check exam rules and readiness" : "Retrieve signed policy and check readiness"}</button>
    <p role="status" aria-live="polite">{busy ? "Checking…" : message}</p>
    {result && <>
      <Section className="text-2xl font-medium">{result.policy.schemaVersion === 2 ? `Exam rules (app default, version ${result.policy.version}). These are not issued by the exam service.` : `Verified policy ${result.policy.policyId}, version ${result.policy.version}`}</Section>
      <p>Profile: {result.policy.profile}. {result.ready ? "Readiness checks allow a recheck." : "Entry blocked."} {now >= result.expiresAt ? "Policy expired. Retrieve a fresh policy." : "Policy expires at " + new Date(result.expiresAt).toLocaleTimeString() + "."}</p>
      <ul className="list-disc space-y-2 pl-6">{result.checks.map(check => <li key={check.id}><strong>{check.id}: {check.status}</strong> ({check.required ? "required" : "optional"}) — {check.detail}{check.forbidden ? " Confirmed forbidden condition: entry blocked." : ""}</li>)}</ul>
      {result.warnings.length > 0 && <div><Section className="text-2xl font-medium">Reduced-protection warnings</Section><ul className="list-disc pl-6">{result.warnings.map(w => <li key={w}>{w}</li>)}</ul></div>}
      <dl className="space-y-2">
        <dt className="font-semibold">Clipboard</dt><dd>Clear current clipboard on activation: {result.policy.clipboard.clearOnEntry ? "yes" : "no"}. Copy: {result.policy.clipboard.allowCopy ? "allowed" : "blocked"}. Paste: {result.policy.clipboard.allowPaste ? "allowed" : "blocked"}. {result.policy.clipboard.accommodation}</dd>
        <dt className="font-semibold">Forbidden applications</dt><dd>{result.policy.forbiddenApplications.join(", ") || "None listed"}. Close forbidden applications yourself; the client will not terminate unrelated programs.</dd>
        <dt className="font-semibold">Approved assistive tools</dt><dd>{result.policy.approvedAssistiveTools.join(", ") || "None listed"}</dd>
        <dt className="font-semibold">Exit rules</dt><dd>Staff authorization required for ordinary exit. Demo emergency exit: {result.policy.exit.emergencyDemoExit ? "available" : "not permitted by this profile"}. Demo limit: {result.policy.exit.maxDemoSeconds} seconds.</dd>
        {Object.entries(result.policy.navigation).map(([kind, rules]) => <div key={kind}><dt className="font-semibold">{kind} navigation/resources</dt><dd>{rules.join(", ") || "No approved rules listed"}</dd></div>)}
      </dl>
      <label className="flex min-h-10 items-center gap-3"><input type="checkbox" checked={acknowledged} onChange={e => setAcknowledged(e.target.checked)} />I understand the clipboard rules, reduced protection and recovery options.</label>
      <button type="button" className="min-h-10 rounded border px-4 font-medium disabled:opacity-60" disabled={busy || consumed || !result.ready || !acknowledged || now >= result.expiresAt} onClick={() => void recheck()}>{onEntry ? "Enter protected exam" : "Recheck before entry (preview only)"}</button>
    </>}
  </section>;
}
