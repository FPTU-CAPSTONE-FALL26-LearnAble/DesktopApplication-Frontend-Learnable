import type { Observation } from "@shared/contracts/preflight";
import { deviceProtection as t } from "@shared/strings/desktop";

/**
 * Ordinary app-switching shortcuts the companion suppresses with a low-level keyboard hook, by name only.
 * Raw key codes and keystrokes never cross this boundary.
 */
export const blockedInputKinds = ["alt-tab", "alt-esc", "ctrl-esc", "windows-key", "windows-tab", "alt-f4"] as const;
export type BlockedInputKind = typeof blockedInputKinds[number];
/** Shortcuts the hook sees but deliberately lets through, so recovery stays available. */
export const observedInputKinds = ["task-manager"] as const;
export type ObservedInputKind = typeof observedInputKinds[number];
export type InputEvent =
  | { disposition: "blocked"; kind: BlockedInputKind; count: number }
  | { disposition: "observed"; kind: ObservedInputKind; count: number };
/** `healthy`: the enforcing hook was just proven to still receive input. `events`: confirmed since the last probe. */
export interface InputProbe { healthy: boolean; events: InputEvent[] }
export interface InputSession {
  /** Installs a pass-through hook that suppresses nothing, proves it receives input, and removes it. */
  check(): Promise<boolean>;
  /** Installs the enforcing hook (and best-effort Precision Touchpad 3/4-finger & fullscreen edge-gesture restrictions) and proves it receives input. Repeating it reinstalls the one hook. */
  enforce(windowHandle?: bigint): Promise<boolean>;
  /** Recovers any leftover Precision Touchpad backup from a prior unclean exit without installing a hook. */
  restore?(): Promise<boolean>;
  probe(): Promise<InputProbe>;
  /** Releases the hook with the companion. Safe to repeat. */
  close(): void;
}
/** Extracts a positive Windows HWND from Electron's `BrowserWindow.getNativeWindowHandle()` buffer. */
export function nativeWindowHandle(window: { getNativeWindowHandle?(): Buffer } | null | undefined): bigint | undefined {
  const buffer = window?.getNativeWindowHandle?.();
  if (!buffer) return undefined;
  const handle = buffer.length >= 8 ? buffer.readBigUInt64LE(0) : buffer.length >= 4 ? BigInt(buffer.readUInt32LE(0)) : 0n;
  return handle > 0n ? handle : undefined;
}
export interface InputSource {
  /** `lifetimeMs` ties the companion to the recovery lease; `onLost` fires if it dies, is replaced or breaks protocol. */
  openInput(options: { lifetimeMs: number; onLost(): void }): Promise<InputSession>;
}
export interface InputHandlers {
  /** Required hook coverage stopped holding (silently removed, unresponsive or companion lost). */
  failed(): void;
  /** The hook was reinstated after a failure. It never authorizes anything by itself. */
  restored(): void;
  blocked(event: InputEvent): void;
}

export const INPUT_COVERAGE = "Alt+Tab, Alt+Esc, Ctrl+Esc, the Windows key (including Task View), Alt+F4, Windows Precision Touchpad 3- and 4-finger gestures and fullscreen touch edge swipes are restricted while the exam runs, and restored automatically when you leave. This is not a complete lock: Ctrl+Alt+Del, the Windows security screen and Task Manager stay available, your screen reader's own commands are not blocked, and the app cannot stop every way of leaving the exam.";

/** Verifies and applies ordinary shortcut controls through a bounded companion channel. It never terminates anything. */
/**
 * Failed probes in a row before the hook counts as lost. One failure is not proof: the probe's test key press cannot reach
 * the hook while Start, search or another system screen is in front (the Windows key itself can bring one up).
 */
export const PROBE_MISSES_BEFORE_FAILED = 3;

export function createInputObserver(source: InputSource, options: { pollMs?: number; checkLifetimeMs?: number } = {}) {
  return {
    /** Best-effort startup recovery: restores any Precision Touchpad gesture backup left behind by an unclean exit. */
    async recover(): Promise<void> {
      let session: InputSession | undefined;
      try {
        session = await source.openInput({ lifetimeMs: options.checkLifetimeMs ?? 10_000, onLost() {} });
        await session.restore?.();
      } catch { /* Startup recovery is best-effort and never blocks launch. */ }
      finally { try { session?.close(); } catch { /* Best effort. */ } }
    },
    /** Side-effect-free readiness for pre-flight and the rechecks that precede admission. */
    async assess(): Promise<{ observation: Observation }> {
      let session: InputSession | undefined;
      try {
        session = await source.openInput({ lifetimeMs: options.checkLifetimeMs ?? 10_000, onLost() {} });
        if (await session.check()) return { observation: { status: "pass", detail: INPUT_COVERAGE } };
        return { observation: { status: "fail", detail: t.input.notInstalled } };
      } catch { return { observation: { status: "unknown", detail: t.input.notVerified } }; }
      finally { try { session?.close(); } catch { /* Closing cannot change the verdict. */ } }
    },
    /**
     * Applies the hook for the restriction session and watches its health. A hook that fails its probe is reinstated at
     * once and reported as failed after PROBE_MISSES_BEFORE_FAILED failures in a row (a lost companion at once); the next
     * healthy probe reports it restored. The result's `stop` releases the companion and may be repeated.
     */
    async start(handlers: InputHandlers, lifetimeMs: number, windowHandle?: bigint): Promise<{ applied: boolean; stop(): void }> {
      let stopped = false, lost = false, unhealthy = false, generation = 0, misses = 0;
      let timer: ReturnType<typeof setInterval> | undefined;
      const safe = (call: () => void) => { try { call(); } catch { /* An observer cannot stop enforcement. */ } };
      const fail = () => { if (!unhealthy && !stopped) { unhealthy = true; safe(() => handlers.failed()); } };
      const stop = () => { stopped = true; if (timer) clearInterval(timer); };
      let session: InputSession | undefined;
      try {
        session = await source.openInput({ lifetimeMs, onLost: () => { if (!stopped) { lost = true; fail(); } } });
        if (!(await session.enforce(windowHandle))) { stop(); try { session.close(); } catch { /* Best effort. */ } return { applied: false, stop() {} }; }
      } catch { stop(); try { session?.close(); } catch { /* Best effort. */ } return { applied: false, stop() {} }; }
      const open = session;
      const check = async () => {
        if (stopped || lost) return;
        const mine = ++generation;
        try {
          const probe = await open.probe();
          if (stopped || lost || mine !== generation) return;
          for (const event of probe.events) safe(() => handlers.blocked(event));
          if (probe.healthy) { misses = 0; if (unhealthy) { unhealthy = false; safe(() => handlers.restored()); } return; }
          if (++misses >= PROBE_MISSES_BEFORE_FAILED) fail();
          // Try to reinstate; the next healthy probe, not this call, proves it worked.
          await open.enforce(windowHandle);
        } catch { if (!stopped && mine === generation) { lost = true; fail(); } }
      };
      timer = setInterval(() => { void check(); }, options.pollMs ?? 1000);
      timer.unref?.();
      return { applied: true, stop() { stop(); try { open.close(); } catch { /* Release is best effort; the companion also ends with its lease. */ } } };
    },
  };
}
