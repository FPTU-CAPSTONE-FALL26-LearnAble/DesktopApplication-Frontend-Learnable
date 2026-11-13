import { logProctoringEvent } from "@/api/proctoring";
export function reportCameraEvent(attemptId: string, type: "camera-on" | "camera-off"): void {
  void logProctoringEvent({ sessionId: attemptId, type, at: new Date().toISOString() }).catch(() => {});
}
