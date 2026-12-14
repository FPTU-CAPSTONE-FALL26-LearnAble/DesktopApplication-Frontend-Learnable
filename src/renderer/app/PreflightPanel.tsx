import { useEffect, useId, useState, type MutableRefObject } from "react";
import { Check, Info, LoaderCircle, ShieldCheck, TriangleAlert } from "lucide-react";
import { Button } from "@/shared/ui/primitives/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/ui/primitives/card";
import { cn } from "@/shared/ui/cn";
import type { PreflightApi, PreflightResult, ScheduleScope } from "@shared/contracts/preflight";
import { deviceProtection, preflight as t } from "@/strings";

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
  const checkFailed = !busy && !result?.ready && Boolean(result || message);
  useEffect(() => {
    if (!entry) return;
    entry.current = canEnter ? () => void enter() : null;
    return () => { entry.current = null; };
  });

  return (
    <section
      aria-labelledby={headingId}
      className={cn(
        "flex w-full flex-col gap-4 text-base",
        !embedded && "mx-auto max-w-4xl p-6",
      )}
    >
      <div className={cn("grid gap-4", embedded ? "lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]" : "grid-cols-1")}>
        <Card size="sm" className="border-2 border-input-border text-base ring-0">
          <CardHeader>
            <CardTitle className="flex items-center gap-2.5">
              <ShieldCheck aria-hidden className="size-[1.25em] shrink-0 text-primary" />
              <Title
                id={headingId}
                tabIndex={embedded ? -1 : undefined}
                className={embedded ? "m-0 text-xl/snug font-semibold outline-none" : "m-0 text-3xl/snug font-semibold"}
              >
                {t.title}
              </Title>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="m-0 flex list-disc flex-col gap-1.5 pl-5">
              <li>{policy && !policy.clipboard.clearOnEntry ? t.rules.clipboardKept : t.rules.clipboardCleared}</li>
              <li>{policy?.clipboard.allowCopy || policy?.clipboard.allowPaste ? t.rules.copyPasteArranged : t.rules.copyPasteOff}</li>
              <li>{t.rules.capture}</li>
              <li>{t.rules.doNotDisturb}</li>
              {policy?.forbiddenApplications.length ? <li>{t.rules.closeApps(policy.forbiddenApplications)}</li> : null}
              {policy?.approvedAssistiveTools.length ? <li>{t.rules.assistiveTools(policy.approvedAssistiveTools)}</li> : null}
              <li>{t.rules.leaveEarly}</li>
              {policy?.exit.emergencyExit ? <li>{t.rules.emergencyExit}</li> : null}
            </ul>
          </CardContent>
        </Card>

        <Card
          size="sm"
          className={cn(
            "border-2 text-base ring-0",
            checkFailed ? "border-warning-foreground" : "border-input-border",
          )}
        >
          <CardHeader>
            <CardTitle className="flex items-center gap-2.5">
              {busy && !consumed ? (
                <LoaderCircle aria-hidden className="size-[1.25em] shrink-0 motion-safe:animate-spin" />
              ) : result?.ready ? (
                <span aria-hidden className="flex size-[1.4em] shrink-0 items-center justify-center rounded-full bg-green-600 text-white dark:bg-green-500 dark:text-neutral-950">
                  <Check className="size-[0.85em]" strokeWidth={3} />
                </span>
              ) : checkFailed ? (
                <TriangleAlert aria-hidden className="size-[1.25em] shrink-0 text-warning-foreground" />
              ) : (
                <ShieldCheck aria-hidden className="size-[1.25em] shrink-0 text-muted-foreground" />
              )}
              <Section className="m-0 text-xl/snug font-semibold">{t.computerCheck}</Section>
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <p
              role="status"
              aria-live="polite"
              className={cn(
                "m-0 font-semibold",
                result?.ready ? "text-success-foreground" : checkFailed ? "text-warning-foreground" : "text-foreground",
              )}
            >
              {busy && !consumed ? t.checking : message}
            </p>
            {result ? (
              <p className="m-0 text-muted-foreground">{t.passed(passed, result.checks.length)}</p>
            ) : null}
            {blocking.length ? (
              <div className="flex flex-col gap-1.5">
                <p className="m-0 font-medium">{t.fixThese}</p>
                <ul className="m-0 flex list-disc flex-col gap-1 pl-5">{blocking.map(c => <li key={c.id}>{line(c)}</li>)}</ul>
              </div>
            ) : null}
            {reduced.length ? (
              <div className="flex flex-col gap-1.5">
                <p className="m-0 font-medium">{t.reducedIntro}</p>
                <ul className="m-0 flex list-disc flex-col gap-1 pl-5">{reduced.map(c => <li key={c.id}>{line(c)}</li>)}</ul>
              </div>
            ) : null}
            {checkFailed ? (
              <div className="pt-1">
                <Button type="button" variant="outline" size="exam" disabled={!api} onClick={() => void prepare()}>
                  {t.checkAgain}
                </Button>
              </div>
            ) : null}
            {result?.ready && !entry ? (
              <div className="pt-1">
                <Button type="button" size="exam" disabled={!canEnter} onClick={() => void enter()}>
                  {onEntry ? t.enter : t.previewCheckAgain}
                </Button>
              </div>
            ) : null}
          </CardContent>
        </Card>
      </div>

      {result?.ready ? (
        <p className="m-0 flex items-center justify-center gap-2 text-center text-base text-muted-foreground">
          <Info aria-hidden className="size-[1.15em] shrink-0" />
          <span>{t.agree}</span>
        </p>
      ) : null}
    </section>
  );
}

/** The one-sentence outcome announced after a check. */
function summary(result: PreflightResult, entering: boolean) {
  const blocking = result.checks.filter(c => c.forbidden || (c.required && c.status !== "pass")).length;
  if (blocking) return t.cannotEnterYet(blocking);
  return entering ? t.readyToEnter : t.ready;
}

/** A check that did not pass, by name, with what to do: in the student's language, never main's English `detail`. */
function line(check: PreflightResult["checks"][number]) {
  const name = t.checkNames[check.id];
  if (check.forbidden) {
    const apps = check.id === "forbidden-applications" ? check.applications ?? [] : [];
    return apps.length ? t.foundApps(name, deviceProtection.processes.forbidden(apps)) : t.found(name);
  }
  return check.status === "unknown" ? t.notChecked(name) : t.notWorking(name);
}
