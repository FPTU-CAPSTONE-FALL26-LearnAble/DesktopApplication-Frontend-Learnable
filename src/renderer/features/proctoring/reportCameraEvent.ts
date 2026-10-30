import { logProctoringEvent } from "@/api/proctoring";
export function reportCameraEvent(sessionId: string, type: "camera-on" | "camera-off"): void {
  void logProctoringEvent({ sessionId, type, at: new Date().toISOString() }).catch(() => {});
}
