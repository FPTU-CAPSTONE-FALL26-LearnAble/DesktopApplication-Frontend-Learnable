import type { Observation } from "@shared/contracts/preflight";
import { deviceProtection as t } from "@shared/strings/desktop";

/**
 * Coarse, documented heuristics only. The companion reports which kind of well-known virtualization marker it saw,
 * never the underlying hardware strings, serial numbers or a device fingerprint.
 * - `firmware-vendor`: firmware/system manufacturer matches a known hypervisor vendor.
 * - `system-model`: system product name matches a known virtual machine model.
 * - `guest-driver`: a known hypervisor guest driver or service is installed.
 */
export const vmIndicators = ["firmware-vendor", "system-model", "guest-driver"] as const;
export type VmIndicator = typeof vmIndicators[number];
/** `complete` is false when any probe could not be read, so absence of indicators cannot be trusted. */
export interface VmReading { indicators: VmIndicator[]; complete: boolean }
export interface VmSource { read(): Promise<VmReading> }
/** `detected`: a known marker was seen. `not-detected`: all probes ran and found none. `unknown`: not determinable. */
export type VmVerdict = "detected" | "not-detected" | "unknown";
export interface VmAssessment { verdict: VmVerdict; observation: Observation }


function judge(reading: VmReading): VmAssessment {
  // Defense in depth: only allowlisted indicator kinds can count, whatever the source returns.
  if (reading.indicators.some(i => !(vmIndicators as readonly string[]).includes(i))) return unavailable();
  const seen = [...new Set(reading.indicators)];
  if (seen.length) return { verdict: "detected", observation: { status: "fail", forbidden: true, detail: t.vm.detected(seen.length) } };
  if (!reading.complete) return { verdict: "unknown", observation: { status: "unknown", forbidden: false, detail: t.vm.incomplete } };
  return { verdict: "not-detected", observation: { status: "pass", forbidden: false, detail: t.vm.notDetected } };
}
const unavailable = (): VmAssessment => ({ verdict: "unknown", observation: { status: "unknown", forbidden: false, detail: t.vm.unavailable } });

/** Classifies bounded companion observations. A failed read is unknown, never not-detected. */
export function createVmObserver(source: VmSource) {
  return {
    async assess(): Promise<VmAssessment> {
      try { return judge(await source.read()); } catch { return unavailable(); }
    },
  };
}
