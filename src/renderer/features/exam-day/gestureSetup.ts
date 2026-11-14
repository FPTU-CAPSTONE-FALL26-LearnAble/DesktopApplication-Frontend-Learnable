import { readGestureConfiguration } from "@/api/gestureConfiguration";
import { DEFAULT_GESTURE_SETUP, gestureSetupFrom } from "@/lib/gesture/configuration";
import type { GestureSetup } from "@shared/domain/gestures";

/** Pre-flight waits no longer than this for the gesture configuration; entry is never blocked by it. */
const READ_TIMEOUT_MS = 5000;

/**
 * Reads the university's gesture configuration for this pre-flight. Any failure (unreachable, refused, not understood,
 * too slow) gives the built-in settings, which the device check announces; it never throws.
 */
export async function readGestureSetup(): Promise<GestureSetup> {
  try {
    return gestureSetupFrom(await readGestureConfiguration(AbortSignal.timeout(READ_TIMEOUT_MS)));
  } catch {
    return DEFAULT_GESTURE_SETUP;
  }
}
