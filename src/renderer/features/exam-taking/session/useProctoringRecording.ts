import { useEffect } from "react";
import { announce } from "@/shared/a11y/announcer";
import { cues } from "@/lib/audio/cues";
import { examPlayer } from "@/strings";
import { openProctoringRecorder } from "../recording/recorder";
import { realRecorderPorts } from "../recording/ports";
import { finishRecording, finishRecordingSoon, recorderFor, type OpenRecorder } from "../recording/registry";

export type RecordingNotice = "started" | "resumed" | "unavailable" | "denied";

/** Who hears of camera changes for each attempt (its activity log), besides the student. The recorder outlives the screen. */
const listeners = new Map<string, (notice: RecordingNotice) => void>();

/** Tells the attempt's screen, if one is listening, what the recorder just told the student. */
export function notifyRecordingListener(attemptId: string, notice: RecordingNotice): void {
  listeners.get(attemptId)?.(notice);
}

/** The real recorder: the student hears when recording starts, and at once when the camera cannot be used. */
const realOpen: OpenRecorder = target => openProctoringRecorder(target, realRecorderPorts(target.candidateId, target.attemptId,
  message => {
    announce(examPlayer.recording[message], { assertive: message === "unavailable" || message === "denied" });
    if (message === "unavailable" || message === "denied") cues.play("warning");
    else if (message === "resumed") cues.play("online");
    notifyRecordingListener(target.attemptId, message);
  }));

/**
 * Records the proctoring camera while `active` (answering, before submit or the deadline), when the exam service
 * requires it for this attempt. Turning inactive stops the camera at once; leaving the screen stops it too. Segments
 * already recorded keep uploading in the background until the exam service's upload deadline.
 */
export function useProctoringRecording(attempt: { attemptId: string; examScheduleId: string }, candidateId: string,
  cameraDeviceId: string | null, active: boolean, open: OpenRecorder = realOpen, onNotice?: (notice: RecordingNotice) => void): void {
  const { attemptId, examScheduleId } = attempt;
  useEffect(() => {
    if (!onNotice) return;
    listeners.set(attemptId, onNotice);
    return () => { if (listeners.get(attemptId) === onNotice) listeners.delete(attemptId); };
  }, [attemptId, onNotice]);
  useEffect(() => {
    if (!active) { finishRecording(attemptId); return; }
    try { recorderFor({ attemptId, examScheduleId, candidateId, cameraDeviceId }, open); }
    catch { return; /* Recording never holds up the exam. */ }
    return () => finishRecordingSoon(attemptId);
    // The camera chosen at the device check is fixed for the attempt, so it is read once and is not a dependency.
  }, [attemptId, examScheduleId, candidateId, active, open]);
}
