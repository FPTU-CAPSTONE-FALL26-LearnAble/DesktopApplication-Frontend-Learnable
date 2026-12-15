import { useEffect, useRef, useState } from "react";
import type { LockdownState } from "@shared/contracts/lockdown";
import { serviceConnectivity as messages } from "@/strings";
import { statusToneClass } from "@/lib/accessibility/statusTone";
import { cn } from "@/shared/ui/cn";

/**
 * True while the suspension panel explains a 30-second outage itself. Its alert then carries the speech, so this
 * banner stays visible but silent (one spoken message per change).
 */
export function suspensionExplainsOutage(state: LockdownState): boolean {
  const reasons = state.suspensions.length ? state.suspensions : state.reason ? [state.reason] : [];
  return state.phase === "Suspended" && reasons.includes("service-disconnected");
}

/**
 * Announces main's view of exam-service reachability (it polls the attempt itself), never the browser's online flag,
 * once per change. The countdown is deliberately not announced.
 */
export function ServiceConnectivity({ state }: { state: LockdownState }) {
  const live = state.admission !== null && state.lockdownId !== null && ["Active", "Suspended"].includes(state.phase) && !state.suspensions.includes("submission-reconciliation");
  const [restored, setRestored] = useState(false);
  const previous = useRef(state.connectivity);
  useEffect(() => {
    if (previous.current !== "connected" && state.connectivity === "connected" && live) setRestored(true);
    else if (state.connectivity !== "connected" || !live) setRestored(false);
    previous.current = state.connectivity;
  }, [state.connectivity, live]);
  const text = !live ? "" : state.connectivity === "connected" ? (restored ? messages.restored : "") : messages[state.connectivity];
  const silent = text !== "" && suspensionExplainsOutage(state);
  // Theme tones, so the bar follows every contrast theme: a warning while the service is out, success once it is back.
  const banner = cn("border-b border-border px-4 py-2 text-xl", statusToneClass[state.connectivity === "connected" ? "success" : "warning"]);
  // The live region stays mounted so later changes are spoken; a silent banner is shown outside it.
  return <>
    <div role="status" aria-atomic="true" className={text && !silent ? banner : "sr-only"}>{silent ? "" : text}</div>
    {silent ? <div className={banner}>{text}</div> : null}
  </>;
}
