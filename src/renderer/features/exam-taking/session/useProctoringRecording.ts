import { useEffect } from "react";
import { announce } from "@/shared/a11y/announcer";
import { examPlayer } from "@/strings";
import { openProctoringRecorder } from "../recording/recorder";
import { realRecorderPorts } from "../recording/ports";
import { finishRecording, finishRecordingSoon, recorderFor, type OpenRecorder } from "../recording/registry";

/** The real recorder: the student hears when recording starts, and at once when the camera cannot be used. */
const realOpen: OpenRecorder = target => openProctoringRecorder(target, realRecorderPorts(target.candidateId, target.attemptId,
  message => announce(examPlayer.recording[message], { assertive: message === "unavailable" || message === "denied" })));

/**
 * Records the proctoring camera while `active` (answering, before submit or the deadline), when the exam service
 * requires it for this attempt. Turning inactive stops the camera at once; leaving the screen stops it too. Segments
 * already recorded keep uploading in the background until the exam service's upload deadline.
 */
export function useProctoringRecording(attempt: { attemptId: string; examScheduleId: string }, candidateId: string,
  cameraDeviceId: string | null, active: boolean, open: OpenRecorder = realOpen): void {
  const { attemptId, examScheduleId } = attempt;
  useEffect(() => {
    if (!active) { finishRecording(attemptId); return; }
    try { recorderFor({ attemptId, examScheduleId, candidateId, cameraDeviceId }, open); }
    catch { return; /* Recording never holds up the exam. */ }
    return () => finishRecordingSoon(attemptId);
    // The camera chosen at the device check is fixed for the attempt, so it is read once and is not a dependency.
  }, [attemptId, examScheduleId, candidateId, active, open]);
}
