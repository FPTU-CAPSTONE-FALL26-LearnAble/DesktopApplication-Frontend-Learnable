import type { MonitoringCameraStatus } from "@shared/domain/monitoring";
import type { ProctoringRecorder, RecordingTarget } from "./recorder";

/**
 * The recorder of each attempt on this device. It lives apart from the exam screen: after submit the screen gives way
 * to the receipt while the last segments are still uploading.
 */
const recorders = new Map<string, ProctoringRecorder>();
/** Finishes asked for by a screen that went away, held one tick so a remount (React StrictMode) keeps the recorder. */
const pendingFinish = new Map<string, ReturnType<typeof setTimeout>>();

export type OpenRecorder = (target: RecordingTarget) => ProctoringRecorder;

/** The attempt's recorder, opened on first use. A finished one is kept: a submitted attempt is not recorded again. */
export function recorderFor(target: RecordingTarget, open: OpenRecorder): ProctoringRecorder {
  const waiting = pendingFinish.get(target.attemptId);
  if (waiting !== undefined) { clearTimeout(waiting); pendingFinish.delete(target.attemptId); }
  let recorder = recorders.get(target.attemptId);
  if (!recorder) { recorder = open(target); recorders.set(target.attemptId, recorder); }
  return recorder;
}

/** Stops the camera for this attempt soon (unless the screen comes straight back); uploads carry on. */
export function finishRecordingSoon(attemptId: string): void {
  if (pendingFinish.has(attemptId) || !recorders.has(attemptId)) return;
  pendingFinish.set(attemptId, setTimeout(() => {
    pendingFinish.delete(attemptId);
    void recorders.get(attemptId)?.finish();
  }, 0));
}

/** Stops the camera for this attempt now; uploads carry on. */
export function finishRecording(attemptId: string): void {
  const waiting = pendingFinish.get(attemptId);
  if (waiting !== undefined) { clearTimeout(waiting); pendingFinish.delete(attemptId); }
  void recorders.get(attemptId)?.finish();
}

/** The proctoring camera of this attempt as Live Monitoring should see it. */
export function recordingCameraStatus(attemptId: string): MonitoringCameraStatus {
  return recorders.get(attemptId)?.cameraStatus() ?? "Unknown";
}

/** Tests only. */
export function resetRecorders(): void {
  for (const timer of pendingFinish.values()) clearTimeout(timer);
  pendingFinish.clear();
  for (const recorder of recorders.values()) recorder.abort();
  recorders.clear();
}
