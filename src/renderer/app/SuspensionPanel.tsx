import { useId } from "react";
import type { LockdownState } from "@shared/contracts/lockdown";
import { suspension as t } from "@/strings";
import { statusToneClass } from "@/lib/accessibility/statusTone";
import { cn } from "@/shared/ui/cn";

// Reasons the student clears by fixing the problem and using emergency recovery or a restart (ADR 0009).
// Lost keyboard controls resume by themselves once the controls hold again.
const securityReasons = new Set(["forbidden-process-detected", "process-inspection-unavailable", "required-window-control-failed"]);

/** Explains why answering is suspended and how the student recovers. There is no staff authorization (ADR 0009). */
export function SuspensionPanel({ state }: { state: LockdownState }) {
  const field = useId();
  if (state.phase !== "Suspended" || !state.lockdownId) return null;
  const reasons = state.suspensions.length ? state.suspensions : state.reason ? [state.reason] : [];
  // A refused sign-in on its own is explained, and announced, by the re-sign-in prompt.
  if (reasons.every(reason => reason === "sign-in-refused")) return null;
  const canResume = reasons.some(reason => securityReasons.has(reason));
  const reasonKey = [...reasons].sort().join("|");
  return <section aria-labelledby={`${field}-title`} className={cn("border-b border-border px-4 py-3 text-xl", statusToneClass.danger)}>
    {/* One alert says what happened, why, and that work is safe, with no hidden copy to be read twice. It is keyed by
        the set of reasons, so it is spoken again only when that set changes, not on every state update. */}
    <div key={reasonKey} role="alert">
      <h2 id={`${field}-title`} className="font-semibold">{t.title}</h2>
      <ul className="list-disc pl-6">{reasons.map(reason => <li key={reason}>{t.reasons[reason] ?? t.genericReason}</li>)}</ul>
      <p className="max-w-prose">{t.reassurance}</p>
    </div>
    {reasons.includes("forbidden-process-detected") && state.detectedApplications.length > 0 && <p className="max-w-prose font-medium">{t.closeApps(state.detectedApplications)}</p>}
    {canResume && <p className="max-w-prose font-medium">{t.staffCannotResume}</p>}
    {state.securityLogging && <p className="max-w-prose text-base" data-testid="security-logging">{state.securityLogging.status === "degraded"
      ? t.loggingDegraded(state.securityLogging.unrecordedEvents)
      : state.securityLogging.droppedEvents > 0
        ? t.loggingTrimmed(state.securityLogging.droppedEvents)
        : t.loggingOn}</p>}
    <p className="max-w-prose text-base">{t.emergencyNote}</p>
  </section>;
}
