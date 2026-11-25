import { useEffect, useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import type { DemoState } from "@shared/contracts/demo-recovery";

const COLLAPSED_KEY = "learnable.demoRecovery.collapsed";

function readCollapsed() {
  try { return window.localStorage.getItem(COLLAPSED_KEY) !== "false"; } catch { return true; }
}

/**
 * Outside the router so navigation never hides the emergency control. It floats over the bottom-left corner instead
 * of pushing every screen down, and collapses to a status pill. While a demo is arming or active the emergency exit
 * stays on screen in both states.
 */
export function DemoRecoveryPanel() {
  const api = window.learnable?.demo;
  const [state, setState] = useState<DemoState>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [collapsed, setCollapsed] = useState(readCollapsed);
  useEffect(() => {
    if (!api) return;
    let live = true;
    const update = () => { void api.getState().then(value => { if (live) setState(value); }).catch(() => { if (live) setError("Recovery status unavailable. Use Ctrl+Alt+Shift+F12 or Windows Task Manager."); }); };
    update();
    const timer = setInterval(update, 1000);
    return () => { live = false; clearInterval(timer); };
  }, [api]);
  useEffect(() => {
    try { window.localStorage.setItem(COLLAPSED_KEY, String(collapsed)); } catch { /* Only the collapsed state is not remembered. */ }
  }, [collapsed]);
  if (!api) return null;
  async function start() {
    setBusy(true); setError("");
    try { setState(await api!.start()); }
    catch { setError("Demo could not start. Recovery checks must pass."); }
    finally { setBusy(false); }
  }
  async function exit() {
    try {
      const latest = await api!.getState();
      if (latest.sessionId) setState(await api!.emergencyExit(latest.sessionId));
    }
    catch { setError("Use Ctrl+Alt+Shift+F12 or Windows Task Manager to exit."); }
  }
  const running = busy || state?.phase === "active" || state?.phase === "arming";
  const status = `Recovery: ${state?.phase ?? "checking"}${state?.reason ? ` (${state.reason})` : ""}.${state?.phase === "released" ? " Restart the app for a new demo." : ""}`;
  const exitButton = <button type="button" disabled={!running} className="min-h-10 rounded bg-red-700 px-4 font-semibold text-white disabled:opacity-60" onClick={() => void exit()}>Emergency exit demo</button>;
  const toggle = <button type="button" aria-expanded={!collapsed} aria-controls="demo-recovery-details"
    aria-label={collapsed ? "Show demo recovery" : "Hide demo recovery"} title={collapsed ? "Show demo recovery" : "Hide demo recovery"}
    onClick={() => setCollapsed(value => !value)}
    className="inline-flex size-10 shrink-0 items-center justify-center rounded-full hover:bg-amber-100 focus-visible:outline-2 focus-visible:outline-slate-950">
    {collapsed ? <ChevronUp aria-hidden className="size-5" /> : <ChevronDown aria-hidden className="size-5" />}
  </button>;

  return <aside aria-label="Demo recovery"
    className={`fixed bottom-4 left-4 z-[2147482000] max-w-[min(30rem,calc(100vw-2rem))] border border-dashed border-amber-500 bg-amber-50/95 text-base text-slate-950 shadow-lg backdrop-blur ${collapsed ? "rounded-full py-1 pr-1 pl-4" : "rounded-xl p-4"}`}>
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <strong className={collapsed ? "sr-only" : undefined}>Safe demo recovery</strong>
      <p role="status" className={collapsed ? "m-0 text-sm" : "sr-only"}>{status}</p>
      {collapsed && running ? exitButton : null}
      <span className={collapsed ? undefined : "ml-auto"}>{toggle}</span>
    </div>
    {error && <p role="alert" className="mt-2">{error}</p>}
    {collapsed ? null : <div id="demo-recovery-details" className="mt-2 space-y-2">
      <p className="m-0">{leaseLimit(state?.leaseMs)} Emergency exit: Ctrl+Alt+Shift+F12 or the button below. Windows security and Task Manager remain available. Forced recovery may lose unsaved in-memory edits. Work already saved on this device remains available for recovery. Exiting does not submit an exam.</p>
      <p aria-hidden className="m-0 font-medium">{status}</p>
      <div className="flex flex-wrap gap-2">
        {state?.phase === "idle" && <button type="button" className="min-h-10 rounded border border-current px-4" disabled={busy} onClick={() => void start()}>Start safe demo</button>}
        {exitButton}
      </div>
    </div>}
  </aside>;
}

/** The lease is five minutes unless a development build asked for a longer one. */
function leaseLimit(leaseMs: number | undefined) {
  const minutes = Math.round((leaseMs ?? 300_000) / 60_000);
  return minutes === 5 ? "Maximum five minutes." : `Maximum ${minutes} minutes (development lease).`;
}
