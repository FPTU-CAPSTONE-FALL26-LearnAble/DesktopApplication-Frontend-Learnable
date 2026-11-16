import { useEffect, useRef, useState } from "react";
import type { LockdownApi, LockdownState } from "@shared/contracts/lockdown";
import { pollServiceStatus, requestEvidence } from "@/api/admission";

/** Normal cadence, and a quicker one while trying to restore service. */
export const STATUS_POLL_MS = 10_000, STATUS_RETRY_MS = 3_000;

const messages = {
  interrupted: "The connection to the exam service was interrupted. You can keep answering for a short time. Your answers are saved on this device and will be sent when the service is reachable.",
  disconnected: "Answering is paused because the exam service cannot be reached. Your answers are saved on this device and the exam clock keeps running. Answering resumes automatically once the service is verified. You do not need staff to resume.",
  restored: "The exam service connection was restored.",
} as const;

/**
 * True while the suspension panel explains a 30-second outage itself. Its alert then carries the speech, so this
 * banner stays visible but silent (one spoken message per change).
 */
export function suspensionExplainsOutage(state: LockdownState): boolean {
  const reasons = state.suspensions.length ? state.suspensions : state.reason ? [state.reason] : [];
  return state.phase === "Suspended" && reasons.includes("service-disconnected");
}

/**
 * Measures exam-service reachability by asking for signed status, never by trusting the browser's online flag, and
 * announces connection changes once each. The countdown is deliberately not announced. Main decides what the evidence means.
 */
export function ServiceConnectivity({ state, api = window.learnable?.lockdown, transport = requestEvidence }: {
  state: LockdownState; api?: LockdownApi; transport?: typeof requestEvidence;
}) {
  const latest = useRef(state);
  latest.current = state;
  const live = state.admission !== null && state.lockdownId !== null && ["Active", "Suspended"].includes(state.phase) && !state.suspensions.includes("submission-reconciliation");
  const [restored, setRestored] = useState(false);
  const previous = useRef(state.connectivity);
  useEffect(() => {
    if (previous.current !== "connected" && state.connectivity === "connected" && live) setRestored(true);
    else if (state.connectivity !== "connected" || !live) setRestored(false);
    previous.current = state.connectivity;
  }, [state.connectivity, live]);
  useEffect(() => {
    // Main-built (version 2) admissions carry no signed status to poll; supervision returns with signed status (ticket 20).
    if (!api || !live || state.admission?.schemaVersion !== 1) return;
    let stopped = false, timer: ReturnType<typeof setTimeout> | undefined, healthy = true;
    const schedule = () => {
      // A failed or rejected poll (including one that lost a race for the challenge) is retried quickly inside the window.
      const delay = healthy && latest.current.connectivity === "connected" ? STATUS_POLL_MS : STATUS_RETRY_MS;
      timer = setTimeout(async () => {
        const current = latest.current;
        // One request at a time; a challenge main has not issued yet simply waits for the next state.
        if (current.statusChallenge) { try { healthy = await pollServiceStatus(current, api, transport) === "verified"; } catch { healthy = false; } }
        if (!stopped) schedule();
      }, delay);
    };
    schedule();
    return () => { stopped = true; clearTimeout(timer); };
  }, [api, transport, live]);
  const text = !live ? "" : state.connectivity === "connected" ? (restored ? messages.restored : "") : messages[state.connectivity];
  const silent = text !== "" && suspensionExplainsOutage(state);
  const banner = "border-b border-amber-500 bg-amber-50 px-4 py-2 text-xl text-slate-950";
  // The live region stays mounted so later changes are spoken; a silent banner is shown outside it.
  return <>
    <div role="status" aria-atomic="true" className={text && !silent ? banner : "sr-only"}>{silent ? "" : text}</div>
    {silent ? <div className={banner}>{text}</div> : null}
  </>;
}
