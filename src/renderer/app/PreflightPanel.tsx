import { useEffect, useId, useState, type MutableRefObject } from "react";
import type { PreflightApi, PreflightResult, ScheduleScope } from "@shared/contracts/preflight";
import { preflight as t } from "@/strings";

/** Focus target inside an embedded panel, for a screen whose primary action leads the student to the review. */
export const PREFLIGHT_HEADING_ID = "exam-rules-review";
/** Set by an embedded panel to its entry action while entering is possible, `null` otherwise. */
export type PreflightEntry = MutableRefObject<(() => void) | null>;

export function PreflightPanel({ scope, api = window.learnable?.preflight, onEntry, embedded = false, entry }: {
  scope: ScheduleScope; api?: PreflightApi;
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
  const target = scope.scheduleId;
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(timer); }, []);

  async function prepare() {
    setBusy(true); setResult(undefined); setConsumed(false); setMessage("");
    try {
      if (!api) throw new Error("Desktop bridge unavailable");
      const outcome = await api.prepareSchedule(scope);
      if (outcome.ok) { setResult(outcome.preflight); setMessage(summary(outcome.preflight, Boolean(onEntry))); }
      else setMessage(t.refusals[outcome.reason]);
    } catch {
      setMessage(t.checkFailed);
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
      setMessage(entry.eligible ? t.previewChecked : t.noLongerPass);
    } catch { setMessage(t.expired); }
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
      className={embedded ? "m-0 text-2xl/snug font-semibold outline-none" : "m-0 text-3xl/snug font-semibold"}>{t.title}</Title>

    <ul className="m-0 max-w-prose list-disc space-y-1 pl-6">
      <li>{policy && !policy.clipboard.clearOnEntry ? t.rules.clipboardKept : t.rules.clipboardCleared}</li>
      <li>{policy?.clipboard.allowCopy || policy?.clipboard.allowPaste ? t.rules.copyPasteArranged : t.rules.copyPasteOff}</li>
      <li>{t.rules.capture}</li>
      <li>{t.rules.doNotDisturb}</li>
      {policy?.forbiddenApplications.length ? <li>{t.rules.closeApps(policy.forbiddenApplications)}</li> : null}
      {policy?.approvedAssistiveTools.length ? <li>{t.rules.assistiveTools(policy.approvedAssistiveTools)}</li> : null}
      <li>{t.rules.leaveEarly}</li>
      {policy?.exit.emergencyExit ? <li>{t.rules.emergencyExit}</li> : null}
    </ul>

    <Section className="m-0 text-xl font-semibold">{t.computerCheck}</Section>
    <p role="status" aria-live="polite" className="m-0 font-medium">{busy && !consumed ? t.checking : message}</p>
    {result ? <p className="m-0">{t.passed(passed, result.checks.length)}</p> : null}
    {blocking.length ? <>
      <p className="m-0">{t.fixThese}</p>
      <ul className="m-0 list-disc space-y-1 pl-6">{blocking.map(c => <li key={c.id}>{line(c)}</li>)}</ul>
    </> : null}
    {reduced.length ? <>
      <p className="m-0">{t.reducedIntro}</p>
      <ul className="m-0 list-disc space-y-1 pl-6">{reduced.map(c => <li key={c.id}>{line(c)}</li>)}</ul>
    </> : null}
    {!busy && !result?.ready && (result || message) ? (
      <button type="button" className="min-h-10 rounded border px-4 font-medium" disabled={!api} onClick={() => void prepare()}>{t.checkAgain}</button>
    ) : null}

    {result?.ready ? <>
      <p className="m-0">{t.agree}</p>
      {entry ? null : <button type="button"
        className="min-h-10 rounded border px-4 font-medium disabled:opacity-60" disabled={!canEnter} onClick={() => void enter()}>
        {onEntry ? t.enter : t.previewCheckAgain}
      </button>}
    </> : null}
  </section>;
}

/** The one-sentence outcome announced after a check. */
function summary(result: PreflightResult, entering: boolean) {
  const blocking = result.checks.filter(c => c.forbidden || (c.required && c.status !== "pass")).length;
  if (blocking) return t.cannotEnterYet(blocking);
  return entering ? t.readyToEnter : t.ready;
}

/** A check that did not pass, by name, with what to do. The service's own wording is kept only for found apps. */
function line(check: PreflightResult["checks"][number]) {
  const name = t.checkNames[check.id];
  if (check.forbidden) return check.id === "forbidden-applications" ? t.foundApps(name, check.detail) : t.found(name);
  return check.status === "unknown" ? t.notChecked(name) : t.notWorking(name);
}
