import type { Capability, Observation } from "@shared/contracts/preflight";
import { CAPTURE_COVERAGE } from "./controls";

/** Side-effect-free probes: nothing is cleared or protected until arming. */
export function observeSurfaceReadiness(env: { platform: string; contentProtection: boolean; clipboardClear: boolean }): Partial<Record<Capability, Observation>> {
  return {
    "capture-exclusion": env.platform === "win32" && env.contentProtection
      ? { status: "pass", detail: CAPTURE_COVERAGE }
      : { status: "fail", detail: "Windows content-capture exclusion is unavailable on this device. Screenshots and recordings are not restricted by the app." },
    "clipboard-clear": env.clipboardClear
      ? { status: "pass", detail: "The current clipboard can be cleared once at entry. This cannot be undone. Clipboard history and cloud copies are not changed or deleted." }
      : { status: "fail", detail: "The clipboard cannot be cleared on this device." },
  };
}
