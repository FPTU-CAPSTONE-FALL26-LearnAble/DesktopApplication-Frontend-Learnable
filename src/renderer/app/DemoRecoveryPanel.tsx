import { useEffect, useState } from "react";
import type { DemoState } from "@shared/contracts/demo-recovery";

/** Outside the router so navigation never hides the emergency control. */
export function DemoRecoveryPanel() {
  const api = window.learnable?.demo;
  const [state, setState] = useState<DemoState>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!api) return;
    let live = true;
    const update = () => { void api.getState().then(value => { if (live) setState(value); }).catch(() => { if (live) setError("Recovery status unavailable. Use Ctrl+Alt+Shift+F12 or Windows Task Manager."); }); };
    update();
    const timer = setInterval(update, 1000);
    return () => { live = false; clearInterval(timer); };
  }, [api]);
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
  return <aside aria-label="Demo recovery" className="border-b border-amber-500 bg-amber-50 px-4 py-3 text-xl text-slate-950">
    <strong>Safe demo recovery</strong>
    {state?.phase !== "active" && state?.phase !== "arming" && <p><a className="underline" href="#/preflight">Review signed exam policy and readiness</a></p>}
    <p className="max-w-prose">Maximum five minutes. Emergency exit: Ctrl+Alt+Shift+F12 or the button below. Windows security and Task Manager remain available. Forced recovery may lose unsaved in-memory edits. Work already saved on this device remains available for recovery. Exiting does not submit an exam.</p>
    <p role="status">Recovery: {state?.phase ?? "checking"}{state?.reason ? ` (${state.reason})` : ""}. {state?.phase === "released" ? "Restart the app for a new demo." : ""}</p>
    {error && <p role="alert">{error}</p>}
    {state?.phase === "idle" && <button type="button" className="min-h-10 rounded border border-current px-4 text-lg" disabled={busy} onClick={() => void start()}>Start safe demo</button>}
    <button type="button" disabled={!busy && state?.phase !== "active" && state?.phase !== "arming"} className="min-h-10 rounded bg-red-700 px-4 text-lg font-semibold text-white disabled:opacity-60" onClick={() => void exit()}>Emergency exit demo</button>
  </aside>;
}
