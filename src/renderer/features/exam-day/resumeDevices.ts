import type { DeviceResult } from "@shared/domain/devices";

/** Per student and schedule: another student signing in on this computer never resumes with someone else's check. */
const storageKey = (userId: string, scheduleId: string) => `learnable.resumeDevices.${userId}.${scheduleId}`;

function isDeviceResult(value: unknown): value is DeviceResult {
  if (!value || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  return typeof v.cameraOk === "boolean" && typeof v.audioOk === "boolean" && typeof v.gestureAvailable === "boolean"
    && (v.cameraDeviceId === null || typeof v.cameraDeviceId === "string")
    && (v.audioOutputDeviceId === null || typeof v.audioOutputDeviceId === "string")
    && Boolean(v.gestures) && typeof v.gestures === "object";
}

/**
 * The device check a student passed on this computer for a schedule, kept so that an attempt interrupted by a crash or
 * a lost connection resumes straight into the exam (UC-18). Unreadable or missing: the devices are checked again.
 */
export function savedResumeDevices(userId: string | null | undefined, scheduleId: string): DeviceResult | null {
  if (!userId) return null;
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(storageKey(userId, scheduleId)) ?? "null");
    return isDeviceResult(parsed) && parsed.audioOk ? parsed : null;
  } catch {
    return null;
  }
}

export function saveResumeDevices(userId: string | null | undefined, scheduleId: string, result: DeviceResult): void {
  if (!userId) return;
  try { localStorage.setItem(storageKey(userId, scheduleId), JSON.stringify(result)); } catch { /* A restart checks again. */ }
}

export function clearResumeDevices(userId: string | null | undefined, scheduleId: string): void {
  if (!userId) return;
  try { localStorage.removeItem(storageKey(userId, scheduleId)); } catch { /* Nothing to clear. */ }
}
