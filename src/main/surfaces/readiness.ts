import type { Capability, Observation } from "@shared/contracts/preflight";
import { CAPTURE_COVERAGE } from "./controls";
import { deviceProtection as t } from "@shared/strings/desktop";

/** Side-effect-free probes: nothing is cleared or protected until arming. */
export function observeSurfaceReadiness(env: { platform: string; contentProtection: boolean; clipboardClear: boolean }): Partial<Record<Capability, Observation>> {
  return {
    "capture-exclusion": env.platform === "win32" && env.contentProtection
      ? { status: "pass", detail: CAPTURE_COVERAGE }
      : { status: "fail", detail: t.surfaces.captureUnavailable },
    "clipboard-clear": env.clipboardClear
      ? { status: "pass", detail: t.surfaces.clipboardClearable }
      : { status: "fail", detail: t.surfaces.clipboardNotClearable },
  };
}
