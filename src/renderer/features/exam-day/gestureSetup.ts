import { readGestureConfiguration } from "@/api/gestureConfiguration";
import { DEFAULT_GESTURE_SETUP, gestureSetupFrom } from "@/lib/gesture/configuration";
import { gestureConfigurationSchema, type GestureConfiguration } from "@shared/contracts/gestureConfiguration";
import type { GestureSetup } from "@shared/domain/gestures";

/** Sign-in waits no longer than this for the gesture configuration; entry is never blocked by it. */
const READ_TIMEOUT_MS = 5000;
/** The gesture configuration installed on this computer. It is system-wide, so not kept per student. */
const STORAGE_KEY = "learnable.gestureConfiguration";

/** The university's current gesture configuration, or null when it cannot be read (unreachable, refused, too slow). */
export async function readLatestGestureConfiguration(): Promise<GestureConfiguration | null> {
  try {
    return await readGestureConfiguration(AbortSignal.timeout(READ_TIMEOUT_MS));
  } catch {
    return null;
  }
}

/** The configuration installed on this computer by the last update, or null when there is none (or it is unreadable). */
export function installedGestureConfiguration(): GestureConfiguration | null {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (!stored) return null;
    const parsed = gestureConfigurationSchema.safeParse(JSON.parse(stored));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/** Installs a configuration on this computer; the device check and the exam use it until the next update. */
export function installGestureConfiguration(configuration: GestureConfiguration): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(configuration));
}

/**
 * Whether the student must update this computer's gesture settings before continuing: nothing is installed yet, or the
 * university has saved another version. A configuration that could not be read asks for nothing, so entry is never
 * blocked by it; the installed settings (or the built-in ones) stay.
 */
export function gestureUpdateNeeded(latest: GestureConfiguration | null, installed: GestureConfiguration | null): boolean {
  if (!latest) return false;
  return !installed || installed.version !== latest.version;
}

/** The gesture settings the device check and the exam use: the installed configuration, or the built-in settings. */
export function installedGestureSetup(): GestureSetup {
  const installed = installedGestureConfiguration();
  return installed ? gestureSetupFrom(installed) : DEFAULT_GESTURE_SETUP;
}
