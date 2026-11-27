import { useEffect, useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import type { DemoState } from "@shared/contracts/demo-recovery";
import { demoRecovery as t } from "@/strings";

const COLLAPSED_KEY = "learnable.demoRecovery.collapsed";

function readCollapsed() {
  try { return window.localStorage.getItem(COLLAPSED_KEY) !== "false"; } catch { return true; }
}

/**
 * Outside the router so navigation never hides the emergency control. It floats over the bottom-left corner instead
 * of pushing every screen down, and collapses to a status pill. While a demo is arming or active the emergency exit
 * stays on screen in both states.
 *
 * A demo and development control, not part of the exam: it is hidden from screen readers and Read aloud, and its
 * buttons are left out of the Tab order so focus never lands on something that says nothing. The mouse and the
 * Ctrl+Alt+Shift+F12 emergency shortcut still work.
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
    const update = () => { void api.getState().then(value => { if (live) setState(value); }).catch(() => { if (live) setError(t.statusUnavailable); }); };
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
    catch { setError(t.startFailed); }
    finally { setBusy(false); }
  }
  async function exit() {
    try {
      const latest = await api!.getState();
      if (latest.sessionId) setState(await api!.emergencyExit(latest.sessionId));
    }
    catch { setError(t.exitFallback); }
  }
  const running = busy || state?.phase === "active" || state?.phase === "arming";
  const status = t.status(state?.phase, state?.reason);
  const exitButton = <button type="button" tabIndex={-1} disabled={!running} className="min-h-10 rounded bg-red-700 px-4 font-semibold text-white disabled:opacity-60" onClick={() => void exit()}>{t.emergencyExit}</button>;
  // `title` is the mouse tooltip for the icon-only toggle.
  const toggle = <button type="button" tabIndex={-1} title={collapsed ? t.show : t.hide}
    onClick={() => setCollapsed(value => !value)}
    className="inline-flex size-10 shrink-0 items-center justify-center rounded-full hover:bg-amber-100">
    {collapsed ? <ChevronUp className="size-5" /> : <ChevronDown className="size-5" />}
  </button>;

  return <aside aria-hidden="true" data-testid="demo-recovery"
    className={`fixed bottom-4 left-4 z-[2147482000] max-w-[min(30rem,calc(100vw-2rem))] border border-dashed border-amber-500 bg-amber-50/95 text-base text-slate-950 shadow-lg backdrop-blur ${collapsed ? "rounded-full py-1 pr-1 pl-4" : "rounded-xl p-4"}`}>
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      {collapsed ? <p className="m-0 text-sm">{status}</p> : <strong>{t.title}</strong>}
      {collapsed && running ? exitButton : null}
      <span className={collapsed ? undefined : "ml-auto"}>{toggle}</span>
    </div>
    {error && <p className="mt-2">{error}</p>}
    {collapsed ? null : <div className="mt-2 space-y-2">
      <p className="m-0">{t.details(leaseLimit(state?.leaseMs))}</p>
      <p className="m-0 font-medium">{status}</p>
      <div className="flex flex-wrap gap-2">
        {state?.phase === "idle" && <button type="button" tabIndex={-1} className="min-h-10 rounded border border-current px-4" disabled={busy} onClick={() => void start()}>{t.start}</button>}
        {exitButton}
      </div>
    </div>}
  </aside>;
}

/** The lease is five minutes unless a development build asked for a longer one. */
function leaseLimit(leaseMs: number | undefined) {
  return t.leaseLimit(Math.round((leaseMs ?? 300_000) / 60_000));
}
