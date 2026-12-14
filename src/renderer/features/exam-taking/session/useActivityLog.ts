import { useEffect, useMemo, useRef } from "react";
import type { ActivitySignal } from "@shared/domain/activity";
import { openActivityRecorder, type ActivityRecorder } from "../activity/recorder";

export interface ActivityLog {
  record(signal: ActivitySignal): void;
  end(reason: Parameters<ActivityRecorder["end"]>[0]): void;
}

/**
 * The attempt's activity recorder for as long as the attempt is on screen, fed with main's observations (window, shortcut
 * and application events) as well as the screen's own. Inert when the schedule's policy is off or was not accepted.
 * An emergency exit ends the session as `AppClosed`: leaving does not hand the exam in, but the log says where it stopped.
 */
export function useActivityLog(attempt: { attemptId: string; examScheduleId: string }, candidateId: string,
  open: typeof openActivityRecorder = openActivityRecorder): ActivityLog {
  const recorder = useRef<ActivityRecorder | null>(null);
  const { attemptId, examScheduleId } = attempt;
  useEffect(() => {
    const current = open({ attemptId, examScheduleId }, candidateId);
    recorder.current = current;
    let stop: (() => void) | undefined;
    let stopState: (() => void) | undefined;
    try { stop = window.learnable?.lockdown?.onActivity?.(signal => current.record(signal)); } catch { /* No bridge: screen events only. */ }
    try {
      // Main publishes the reason with "Releasing" first, before restrictions come down; the recorder ignores repeats.
      stopState = window.learnable?.lockdown?.onState?.(state => {
        if (state.reason === "emergency-exit" && (state.phase === "Releasing" || state.phase === "Released")) {
          current.end("AppClosed");
          void current.flush();
        }
      });
    } catch { /* No bridge: no emergency exit to note. */ }
    return () => {
      stop?.();
      stopState?.();
      current.close();
      if (recorder.current === current) recorder.current = null;
    };
  }, [attemptId, examScheduleId, candidateId, open]);
  return useMemo(() => ({
    record: signal => recorder.current?.record(signal),
    end: reason => recorder.current?.end(reason),
  }), []);
}
