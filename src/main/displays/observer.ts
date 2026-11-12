import type { Observation } from "@shared/contracts/preflight";

/** Logical desktop display as the OS enumerates it. Only a count leaves this module. */
export interface LogicalDisplay { id: number; width: number; height: number }
/**
 * Physical output evidence below the logical desktop (mirrored, wireless and virtual outputs may share one logical display).
 * `complete` is true only when the source covers every output kind the policy cares about.
 */
export interface PhysicalTopology { outputs: number; complete: boolean }
export interface DisplaySource {
  logical(): LogicalDisplay[];
  physical(): Promise<PhysicalTopology | undefined>;
  /** Called on display added, removed or metrics changed. Returns the unsubscribe. */
  subscribe(listener: () => void): () => void;
}
/** `uncertain`: no forbidden display is confirmed, but one physical output is not proven. `failed`: enumeration itself failed. */
export type DisplayVerdict = "compliant" | "forbidden" | "uncertain" | "failed";
/** The minimal, content-free summary main may record and act on. */
export interface DisplaySummary { verdict: DisplayVerdict; logical: number | null; physical: number | null }
export interface DisplayAssessment extends DisplaySummary { observation: Observation }

/** Judges displays without equating one logical display with one physical output. */
export function createDisplayObserver(source: DisplaySource, options: { pollMs?: number } = {}) {
  async function assess(): Promise<DisplayAssessment> {
    let logical: number;
    try { logical = source.logical().length; }
    catch { return { verdict: "failed", logical: null, physical: null, observation: { status: "fail", forbidden: false, detail: "Display enumeration failed. The monitor setup could not be verified." } }; }
    let topology: PhysicalTopology | undefined;
    try { topology = await source.physical(); } catch { topology = undefined; }
    const physical = topology && Number.isInteger(topology.outputs) && topology.outputs >= 0 ? topology.outputs : null;
    if (logical === 0) return { verdict: "failed", logical, physical, observation: { status: "fail", forbidden: false, detail: "No active display was reported. The monitor setup could not be verified." } };
    if (logical > 1) return { verdict: "forbidden", logical, physical, observation: { status: "fail", forbidden: true, detail: `${logical} displays are active. Use a single display.` } };
    if (physical !== null && physical > 1) return { verdict: "forbidden", logical, physical, observation: { status: "fail", forbidden: true, detail: `Windows reports ${physical} active display outputs behind one desktop (for example a mirrored display). Use a single display.` } };
    if (physical === 1 && topology?.complete) return { verdict: "compliant", logical, physical, observation: { status: "pass", forbidden: false, detail: "One display and one physical output verified." } };
    const why = physical === null ? "Physical output topology could not be read." : "Physical output coverage is incomplete (wireless or virtual outputs are not covered).";
    return { verdict: "uncertain", logical, physical, observation: { status: "unknown", forbidden: false, detail: `One logical display, but a single physical output is not verified. ${why} Mirrored outputs cannot be ruled out.` } };
  }
  return {
    assess,
    /** Reports each distinct assessment after a display change. Results from superseded checks are dropped. */
    watch(onChange: (assessment: DisplayAssessment) => void) {
      let generation = 0, last = "", stopped = false;
      const check = async () => {
        const mine = ++generation;
        const next = await assess();
        const key = `${next.verdict}|${next.logical}|${next.physical}`;
        if (stopped || mine !== generation || key === last) return;
        last = key;
        try { onChange(next); } catch { /* An observer cannot stop display monitoring. */ }
      };
      const off = source.subscribe(() => { void check(); });
      // Polling is the backstop for physical changes (such as mirroring) the OS does not announce.
      const timer = options.pollMs ? setInterval(() => { void check(); }, options.pollMs) : undefined;
      timer?.unref?.();
      // The first assessment is always reported so a display already present when watching starts is acted on.
      void check();
      return () => { stopped = true; off(); if (timer) clearInterval(timer); };
    },
  };
}
