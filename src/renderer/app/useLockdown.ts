import { useEffect, useRef, useState } from "react";
import type { LockdownState } from "@shared/contracts/lockdown";

export function useLockdown() {
  const [state, setState] = useState<LockdownState>();
  const latest = useRef<LockdownState | undefined>(undefined);
  useEffect(() => {
    const api = window.learnable?.lockdown;
    if (!api) return;
    let live = true;
    const update = (value: LockdownState) => {
      if (live && (!latest.current || value.sequence >= latest.current.sequence)) { latest.current = value; setState(value); }
    };
    const off = api.onState(update);
    void api.getState().then(update).catch(() => { if (live) setState(undefined); });
    return () => { live = false; off(); };
  }, []);
  return state;
}
