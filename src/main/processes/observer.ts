import type { Observation, Policy } from "@shared/contracts/preflight";

/**
 * What the standard-user companion can say about one policy-listed executable name.
 * `verified`: a same-user process whose readable image path ends in that exact name and lies outside the OS directory.
 * `unverified`: a process of that name was seen but its image could not be read, so a name alone is not proof.
 */
export interface ProcessMatch { name: string; identity: "verified" | "unverified" }
/** A bounded channel to the companion. The full process list never crosses it; only policy matches do. */
export interface ProcessSession { scan(): Promise<ProcessMatch[]>; close(): void }
export interface ProcessSource {
  /** `lifetimeMs` ties the companion to the recovery lease; `onLost` fires if it dies, is replaced or breaks protocol. */
  open(names: string[], options: { lifetimeMs: number; onLost(): void }): Promise<ProcessSession>;
}
/** `uncertain`: a match could not be verified or a listed name cannot be inspected. `failed`: inspection itself failed. */
export type ProcessVerdict = "compliant" | "forbidden" | "uncertain" | "failed";
/** Minimal policy-match summary: only policy-listed names, never other applications. */
export interface ProcessSummary { verdict: ProcessVerdict; applications: string[] }
export interface ProcessAssessment extends ProcessSummary { observation: Observation }
type PolicyLists = Pick<Policy, "forbiddenApplications" | "approvedAssistiveTools">;

/** Windows, security and assistive processes are never targets, whatever the policy lists. */
const preserved = new Set(["explorer", "csrss", "wininit", "winlogon", "services", "lsass", "svchost", "dwm", "taskmgr", "msmpeng", "securityhealthservice", "securityhealthsystray", "nvda", "narrator", "magnify", "osk", "voiceaccess", "sihost", "ctfmon", "learnable"]);
const executable = /^[A-Za-z0-9][A-Za-z0-9._-]{0,62}\.exe$/i;
const base = (name: string) => name.trim().toLowerCase().replace(/\.exe$/, "");

/** Splits the policy list into names the companion may inspect and entries that cannot be inspected safely. */
export function planInspection(policy: PolicyLists) {
  const approved = new Set(policy.approvedAssistiveTools.map(base));
  const names: string[] = [];
  let uninspectable = 0;
  for (const entry of policy.forbiddenApplications) {
    if (!executable.test(entry.trim())) { uninspectable++; continue; }
    const key = base(entry);
    if (preserved.has(key) || approved.has(key) || names.some(n => base(n) === key)) continue;
    names.push(entry.trim());
  }
  return { names, uninspectable };
}

function judge(policy: PolicyLists, matches: ProcessMatch[]): ProcessAssessment {
  const { names, uninspectable } = planInspection(policy);
  // Defense in depth: only the names main asked about can count, whatever the companion returns.
  const seen = new Map<string, ProcessMatch>();
  for (const match of matches) {
    const listed = names.find(n => n.toLowerCase() === match.name.toLowerCase());
    if (!listed) continue;
    const prior = seen.get(listed);
    if (!prior || match.identity === "verified") seen.set(listed, { name: listed, identity: match.identity });
  }
  const verified = [...seen.values()].filter(m => m.identity === "verified").map(m => m.name);
  if (verified.length) return { verdict: "forbidden", applications: verified, observation: { status: "fail", forbidden: true, detail: `Close ${verified.join(", ")} yourself, then check again. The exam app does not close applications for you.` } };
  const unverified = [...seen.values()].map(m => m.name);
  if (unverified.length) return { verdict: "uncertain", applications: [], observation: { status: "unknown", forbidden: false, detail: `${unverified.join(", ")} appears to be running but could not be verified. Close it, then check again.` } };
  if (uninspectable) return { verdict: "uncertain", applications: [], observation: { status: "unknown", forbidden: false, detail: "The policy lists an application that this client cannot inspect, so it cannot be ruled out." } };
  return { verdict: "compliant", applications: [], observation: { status: "pass", forbidden: false, detail: names.length ? "No forbidden applications were found among the listed names. Only those names are checked; unlisted applications are not inspected." : "No forbidden applications are listed." } };
}
const failed = (): ProcessAssessment => ({ verdict: "failed", applications: [], observation: { status: "fail", forbidden: false, detail: "Application inspection failed, so forbidden applications could not be ruled out." } });

/** Matches verified policy against companion observations without terminating or listing anything else. */
export function createProcessObserver(source: ProcessSource, options: { pollMs?: number; preflightLifetimeMs?: number } = {}) {
  return {
    /** One-off check for pre-flight and the rechecks that precede admission. */
    async assess(policy: PolicyLists): Promise<ProcessAssessment> {
      const { names } = planInspection(policy);
      if (!names.length) return judge(policy, []);
      let session: ProcessSession | undefined;
      try {
        session = await source.open(names, { lifetimeMs: options.preflightLifetimeMs ?? 10_000, onLost() {} });
        return judge(policy, await session.scan());
      } catch { return failed(); }
      finally { try { session?.close(); } catch { /* Closing cannot change the verdict. */ } }
    },
    /**
     * Watches for the whole restriction session. Each distinct result is reported once; a lost or failing companion
     * is reported as `failed`, never as compliant. The returned function releases the companion.
     */
    async start(policy: PolicyLists, onChange: (summary: ProcessSummary) => void, lifetimeMs: number): Promise<() => void> {
      const { names } = planInspection(policy);
      let stopped = false, lost = false, last = "", generation = 0;
      let timer: ReturnType<typeof setInterval> | undefined;
      let session: ProcessSession | undefined;
      const emit = (next: ProcessAssessment) => {
        const key = `${next.verdict}|${next.applications.join(",")}`;
        if (stopped || key === last) return;
        last = key;
        try { onChange({ verdict: next.verdict, applications: next.applications }); } catch { /* An observer cannot stop monitoring. */ }
      };
      if (!names.length) { emit(judge(policy, [])); return () => { stopped = true; }; }
      const lose = () => { lost = true; if (timer) clearInterval(timer); emit(failed()); };
      try { session = await source.open(names, { lifetimeMs, onLost: () => { if (!stopped) lose(); } }); }
      catch { emit(failed()); return () => { stopped = true; }; }
      const open = session;
      const check = async () => {
        if (lost || stopped) return;
        const mine = ++generation;
        try { const matches = await open.scan(); if (mine === generation && !lost) emit(judge(policy, matches)); }
        catch { if (mine === generation && !stopped) lose(); }
      };
      timer = setInterval(() => { void check(); }, options.pollMs ?? 2000);
      timer.unref?.();
      void check();
      return () => { stopped = true; if (timer) clearInterval(timer); try { open.close(); } catch { /* Release is best effort; the companion also ends with its lease. */ } };
    },
  };
}
