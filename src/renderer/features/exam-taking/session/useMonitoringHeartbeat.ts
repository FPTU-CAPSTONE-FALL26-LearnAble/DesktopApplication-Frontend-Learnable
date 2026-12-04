import { useEffect, useRef } from "react";
import { openMonitoringHeartbeat, type MonitoringHeartbeatSender } from "../monitoring/heartbeat";

/**
 * Keeps the Examiner's Live Monitoring showing this attempt as connected while `active` (answering, before submit or
 * the deadline). Stops for good once `active` turns false or the screen goes; beats at once when the network returns.
 */
export function useMonitoringHeartbeat(attemptId: string, candidateId: string, active: boolean,
  open: typeof openMonitoringHeartbeat = openMonitoringHeartbeat): void {
  const sender = useRef<MonitoringHeartbeatSender | null>(null);
  useEffect(() => {
    if (!active) return;
    let current: MonitoringHeartbeatSender;
    try { current = open(attemptId, candidateId); } catch { return; /* Monitoring never holds up the exam. */ }
    sender.current = current;
    const reconnected = () => { void current.beat(); };
    window.addEventListener("online", reconnected);
    return () => {
      window.removeEventListener("online", reconnected);
      current.stop();
      if (sender.current === current) sender.current = null;
    };
  }, [attemptId, candidateId, active, open]);
}
