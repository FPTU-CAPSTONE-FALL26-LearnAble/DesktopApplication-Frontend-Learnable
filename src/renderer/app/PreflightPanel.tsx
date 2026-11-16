import { useEffect, useId, useState, type MutableRefObject } from "react";
import { isScheduleScope, type Capability, type PolicyScope, type PreflightApi, type PreflightResult, type ScheduleRefusal, type SignedPolicy } from "@shared/contracts/preflight";
import { retrievePolicy } from "@/api/policy";

/**
 * Copy for screen-reader users: short sentences, one fact per list item, the action named the way its button is
 * named, and nothing internal (identifiers, versions, profiles, navigation rules).
 */
const refusals: Record<ScheduleRefusal, string> = {
  ineligible: "You cannot enter this exam now. Ask the invigilator.",
  "not-found": "You are not enrolled in this exam. Ask the invigilator.",
  unauthorized: "Your sign-in has ended. Sign in again.",
  unavailable: "The exam service could not be reached. Try again.",
};

/** What each check protects, in the student's words. */
const checkNames: Record<Capability, string> = {
  "input-restrictions": "Blocking shortcuts that switch apps",
  "vm-detection": "Virtual machine check",
  "forbidden-applications": "Blocked apps",
  "capture-exclusion": "Screenshot protection",
  "clipboard-clear": "Clearing the clipboard",
};


/** Focus target inside an embedded panel, for a screen whose primary action leads the student to the review. */
export const PREFLIGHT_HEADING_ID = "exam-rules-review";
/** Set by an embedded panel to its entry action while entering is possible, `null` otherwise. */
export type PreflightEntry = MutableRefObject<(() => void) | null>;

export function PreflightPanel({ scope, api = window.learnable?.preflight, retrieve = retrievePolicy, onEntry, embedded = false, entry }: {
  scope: PolicyScope; api?: PreflightApi; retrieve?: (scope: Exclude<PolicyScope, { scheduleId: string }>) => Promise<SignedPolicy>;
  onEntry?: (preflight: PreflightResult) => Promise<void>;
  /** Part of another screen: one level below that screen's heading, its width and type. */
  embedded?: boolean;
  /**
   * Embedded only: the host screen's own Enter exam button enters through this, so the panel shows no button of
   * its own (one action per step).
   */
  entry?: PreflightEntry;
}) {
  const Title = embedded ? "h2" : "h1";
  const Section = embedded ? "h3" : "h2";
  const ownId = useId();
  const headingId = embedded ? PREFLIGHT_HEADING_ID : ownId;
  const [result, setResult] = useState<PreflightResult>();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [consumed, setConsumed] = useState(false);
  const [now, setNow] = useState(Date.now());
  const target = isScheduleScope(scope) ? scope.scheduleId : scope.examId;
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(timer); }, []);

  async function prepare() {
    setBusy(true); setResult(undefined); setConsumed(false); setMessage("");
    try {
      if (!api) throw new Error("Desktop bridge unavailable");
      if (isScheduleScope(scope)) {
        const outcome = await api.prepareSchedule(scope);
        if (outcome.ok) { setResult(outcome.preflight); setMessage(summary(outcome.preflight, Boolean(onEntry))); }
        else setMessage(refusals[outcome.reason]);
      } else {
        const prepared = await api.prepare(scope, await retrieve(scope));
        setResult(prepared); setMessage(summary(prepared, Boolean(onEntry)));
      }
    } catch {
      setMessage(isScheduleScope(scope) ? "This computer could not be checked. Try again." : "The exam rules could not be loaded. Try again.");
    }
    finally { setBusy(false); }
  }
  // The computer is checked as soon as the rules are shown; the student only reads and enters.
  useEffect(() => {
    if (api) void prepare();
    // Only a different exam (or a bridge appearing) starts a new check; `prepare` reads the current scope.
  }, [target, api]);

  const expired = result ? now >= result.expiresAt : false;
  // A check is valid for a few minutes. One that runs out before entry is quietly checked again.
  useEffect(() => {
    if (expired && !busy && !consumed) void prepare();
  }, [expired, busy, consumed]);

  async function enter() {
    if (!api || !result) return;
    setBusy(true); setConsumed(true);
    try {
      if (onEntry) { await onEntry(result); return; }
      const entry = await api.requestEntry(result.preflightId);
      setResult(entry.preflight);
      setMessage(entry.eligible ? "Checked again. This preview does not start an exam." : "Some checks no longer pass. Check this computer again.");
    } catch { setMessage("This check has expired. Check this computer again."); }
    finally { setBusy(false); }
  }

  const policy = result?.policy;
  const blocking = result?.checks.filter(c => c.forbidden || (c.required && c.status !== "pass")) ?? [];
  const reduced = result?.checks.filter(c => !c.forbidden && !c.required && c.status !== "pass") ?? [];
  const passed = result ? result.checks.length - blocking.length - reduced.length : 0;
  const canEnter = Boolean(result?.ready) && !busy && !consumed && !expired;
  useEffect(() => {
    if (!entry) return;
    entry.current = canEnter ? () => void enter() : null;
    return () => { entry.current = null; };
  });

  return <section aria-labelledby={headingId}
    className={embedded ? "max-w-225 space-y-4 border-t border-border pt-6 text-base" : "mx-auto max-w-3xl space-y-4 p-6 text-lg"}>
    <Title id={headingId} tabIndex={embedded ? -1 : undefined}
      className={embedded ? "m-0 text-2xl/snug font-semibold outline-none" : "m-0 text-3xl/snug font-semibold"}>Exam rules</Title>

    <ul className="m-0 max-w-prose list-disc space-y-1 pl-6">
      <li>{policy && !policy.clipboard.clearOnEntry ? "Your clipboard is kept." : "Your clipboard is cleared when you enter. Copy anything you need first."}</li>
      <li>{policy?.clipboard.allowCopy || policy?.clipboard.allowPaste ? "Copy and paste follow your approved arrangement." : "Copy and paste are off during the exam."}</li>
      <li>Windows screenshots and screen recording cannot capture the exam. Phone photos are not blocked.</li>
      <li>Turn on Windows Do Not Disturb to stop pop-ups from other apps.</li>
      {policy?.forbiddenApplications.length ? <li>Close these apps first: {policy.forbiddenApplications.join(", ")}.</li> : null}
      {policy?.approvedAssistiveTools.length ? <li>You may use: {policy.approvedAssistiveTools.join(", ")}.</li> : null}
      <li>To leave the exam early, ask the invigilator.</li>
      {policy?.exit.emergencyDemoExit ? <li>Demo only: press Ctrl+Alt+Shift+F12 to leave at once. Unsaved answers may be lost. Leaving does not hand in the exam.</li> : null}
    </ul>

    <Section className="m-0 text-xl font-semibold">Computer check</Section>
    <p role="status" aria-live="polite" className="m-0 font-medium">{busy && !consumed ? "Checking this computer…" : message}</p>
    {result ? <p className="m-0">{passed} of {result.checks.length} checks passed.</p> : null}
    {blocking.length ? <>
      <p className="m-0">Fix these, then check again:</p>
      <ul className="m-0 list-disc space-y-1 pl-6">{blocking.map(c => <li key={c.id}>{line(c)}</li>)}</ul>
    </> : null}
    {reduced.length ? <>
      <p className="m-0">Not available on this computer. You can still enter:</p>
      <ul className="m-0 list-disc space-y-1 pl-6">{reduced.map(c => <li key={c.id}>{line(c)}</li>)}</ul>
    </> : null}
    {!busy && !result?.ready && (result || message) ? (
      <button type="button" className="min-h-10 rounded border px-4 font-medium" disabled={!api} onClick={() => void prepare()}>Check again</button>
    ) : null}

    {result?.ready ? <>
      <p className="m-0">By entering, you agree to these rules.</p>
      {entry ? null : <button type="button"
        className="min-h-10 rounded border px-4 font-medium disabled:opacity-60" disabled={!canEnter} onClick={() => void enter()}>
        {onEntry ? "Enter exam" : "Check again (preview)"}
      </button>}
    </> : null}
  </section>;
}

/** The one-sentence outcome announced after a check. */
function summary(result: PreflightResult, entering: boolean) {
  const blocking = result.checks.filter(c => c.forbidden || (c.required && c.status !== "pass")).length;
  if (blocking) return `You cannot enter yet. ${blocking === 1 ? "1 check needs" : `${blocking} checks need`} attention.`;
  return entering ? "This computer is ready. Press Enter exam to start." : "This computer is ready.";
}

/** A check that did not pass, by name, with what to do. The service's own wording is kept only for found apps. */
function line(check: PreflightResult["checks"][number]) {
  const name = checkNames[check.id];
  if (check.forbidden) return check.id === "forbidden-applications" ? `${name}: ${check.detail}` : `${name}: found. Ask the invigilator.`;
  return `${name}: ${check.status === "unknown" ? "could not be checked" : "not working"}.`;
}
