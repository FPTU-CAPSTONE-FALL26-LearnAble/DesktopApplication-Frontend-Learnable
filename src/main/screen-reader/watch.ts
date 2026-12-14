import { spawn as nodeSpawn, type ChildProcessWithoutNullStreams } from "node:child_process";

type Spawn = (file: string, args: string[], options: { windowsHide: true; stdio: ["pipe", "pipe", "ignore"] }) => ChildProcessWithoutNullStreams;
type Reading = "ON" | "OFF" | "UNKNOWN";
const READINGS = new Set<string>(["ON", "OFF", "UNKNOWN"]);
const MAX_BUFFER = 64, RESTARTS = 3;

export interface ScreenReaderWatch {
  /** The Windows screen reader flag when the probe has read it, otherwise Chromium's accessibility flag. */
  active(): boolean;
  onChange(listener: (active: boolean) => void): () => void;
  stop(): void;
}

/**
 * Watches whether a screen reader runs. The fixed standard-user probe reports Windows' screen reader flag on each
 * change; only the exact words ON, OFF and UNKNOWN are accepted from it. Without a usable reading (not Windows, the
 * probe missing, dead or unsure) the answer is Chromium's flag, re-read when Chromium reports it changed.
 */
export function createScreenReaderWatch(options: {
  /** Fixed install location only; null where there is no probe (not Windows). */
  executable(): string | null;
  /** Chromium's accessibility flag (app.isAccessibilitySupportEnabled). */
  fallback(): boolean;
  /** Registers for Chromium's flag changing (app "accessibility-support-changed"). */
  onFallbackChange(listener: () => void): void;
  spawn?: Spawn;
  log?: (...parts: unknown[]) => void;
}): ScreenReaderWatch {
  const launch: Spawn = options.spawn ?? ((file, args, o) => nodeSpawn(file, args, o) as unknown as ChildProcessWithoutNullStreams);
  const listeners = new Set<(active: boolean) => void>();
  let reading: Reading | null = null, stopped = false, restarts = 0;
  let child: ChildProcessWithoutNullStreams | undefined;
  const active = () => reading === "ON" ? true : reading === "OFF" ? false : options.fallback();
  let last = active();
  const emit = () => {
    const now = active();
    if (now === last) return;
    last = now;
    for (const listener of listeners) { try { listener(now); } catch { /* Isolate subscribers. */ } }
  };

  function start() {
    const file = options.executable();
    if (!file || stopped) return;
    let buffer = "";
    try { child = launch(file, [], { windowsHide: true, stdio: ["pipe", "pipe", "ignore"] }); }
    catch (error) { options.log?.("screen reader probe unavailable:", error); return; }
    const own = child;
    const lost = () => {
      if (child !== own) return;
      child = undefined; reading = null; emit();
      try { own.kill(); } catch { /* Already gone. */ }
      if (!stopped && restarts++ < RESTARTS) start();
    };
    own.on("error", lost);
    own.on("exit", lost);
    own.stdin.on("error", () => { /* The probe exits on its own; a broken pipe is that. */ });
    own.stdout.setEncoding("utf8");
    own.stdout.on("data", (chunk: string) => {
      buffer += chunk;
      let end: number;
      while ((end = buffer.indexOf("\n")) >= 0) {
        const line = buffer.slice(0, end).replace(/\r$/, "");
        buffer = buffer.slice(end + 1);
        if (!READINGS.has(line)) { options.log?.("screen reader probe broke protocol"); lost(); return; }
        reading = line as Reading;
        emit();
      }
      if (buffer.length > MAX_BUFFER) { options.log?.("screen reader probe broke protocol"); lost(); }
    });
  }

  options.onFallbackChange(emit);
  start();
  return {
    active,
    onChange(listener) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    stop() {
      stopped = true;
      const own = child; child = undefined;
      try { own?.stdin.end(); } catch { /* Already gone. */ }
      try { own?.kill(); } catch { /* Already gone. */ }
    },
  };
}
