import { useEffect, useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import type { DemoState } from "@shared/contracts/demo-recovery";
import { demoRecovery as t } from "@/strings";

const COLLAPSED_KEY = "learnable.demoRecovery.collapsed";

function readCollapsed() {
  try { return window.localStorage.getItem(COLLAPSED_KEY) !== "false"; } catch { return true; }
}

/**
 * Outside the router so navigation never hides it. Stays off screen until a recovery session has been released, then
 * floats over the bottom-left corner to say what happened. The emergency exit itself is the global shortcut main
 * registers while a session is arming or active, so it never depends on this panel being visible.
 */
export function DemoRecoveryPanel() {
  const api = window.learnable?.demo;
  const [state, setState] = useState<DemoState>();
  const [collapsed, setCollapsed] = useState(readCollapsed);
  useEffect(() => {
    if (!api) return;
    let live = true;
    const update = () => { void api.getState().then(value => { if (live) setState(value); }).catch(() => { /* Next poll retries. */ }); };
    update();
    const timer = setInterval(update, 1000);
    return () => { live = false; clearInterval(timer); };
  }, [api]);
  useEffect(() => {
    try { window.localStorage.setItem(COLLAPSED_KEY, String(collapsed)); } catch { /* Only the collapsed state is not remembered. */ }
  }, [collapsed]);
  // A verified submission closes the lease normally: the exam page already says so, and there is nothing to recover.
  if (!api || state?.phase !== "released" || state.reason === "lease-closed") return null;
  const status = t.status(state.phase, state.reason);
  const toggle = <button type="button" aria-expanded={!collapsed} aria-controls="demo-recovery-details"
    aria-label={collapsed ? t.show : t.hide} title={collapsed ? t.show : t.hide}
    onClick={() => setCollapsed(value => !value)}
    className="inline-flex size-10 shrink-0 items-center justify-center rounded-full hover:bg-amber-100 focus-visible:outline-2 focus-visible:outline-slate-950">
    {collapsed ? <ChevronUp aria-hidden className="size-5" /> : <ChevronDown aria-hidden className="size-5" />}
  </button>;

  return <aside aria-label={t.label}
    className={`fixed bottom-4 left-4 z-[2147482000] max-w-[min(30rem,calc(100vw-2rem))] border border-dashed border-amber-500 bg-amber-50/95 text-base text-slate-950 shadow-lg backdrop-blur ${collapsed ? "rounded-full py-1 pr-1 pl-4" : "rounded-xl p-4"}`}>
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <strong className={collapsed ? "sr-only" : undefined}>{t.title}</strong>
      <p role="status" className={collapsed ? "m-0 text-sm" : "sr-only"}>{status}</p>
      <span className={collapsed ? undefined : "ml-auto"}>{toggle}</span>
    </div>
    {collapsed ? null : <div id="demo-recovery-details" className="mt-2 space-y-2">
      <p className="m-0">{t.details(leaseLimit(state.leaseMs))}</p>
      <p aria-hidden className="m-0 font-medium">{status}</p>
    </div>}
  </aside>;
}

/** The session's one lease, in whole minutes (at most six hours). */
function leaseLimit(leaseMs: number | undefined) {
  return t.leaseLimit(Math.round((leaseMs ?? 21_600_000) / 60_000));
}
