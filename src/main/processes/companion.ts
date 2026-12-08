import { spawn as nodeSpawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { randomBytes } from "node:crypto";
import type { ProcessMatch, ProcessSession, ProcessSource } from "./observer";
import { blockedInputKinds, observedInputKinds, type InputEvent, type InputProbe, type InputSession, type InputSource } from "../input/observer";
import { PRODUCTION_LEASE_MAX_MS } from "../demo-recovery/lease";
import { vmIndicators, type VmIndicator, type VmReading, type VmSource } from "../vm/observer";

type Spawn = (file: string, args: string[], options: { windowsHide: true; stdio: ["pipe", "pipe", "ignore"] }) => ChildProcessWithoutNullStreams;
const NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,62}\.exe$/i;
const MAX_LINE = 256, MAX_BUFFER = 4096, READY_MS = 3000, SCAN_MS = 4000, INPUT_MS = 6000, MAX_EVENTS = 16;

/**
 * Launches the fixed standard-user companion over private inherited pipes. The executable path is chosen by the
 * caller from the installed app location, never from policy, renderer input or the environment. Only exact,
 * allowlisted message shapes are accepted from it, and only for names main asked about.
 */
export function createCompanionSource(options: { executable(): string; spawn?: Spawn; mainPid?: number; secret?: () => string }): ProcessSource & VmSource & InputSource {
  const launch: Spawn = options.spawn ?? ((file, args, o) => nodeSpawn(file, args, o) as unknown as ChildProcessWithoutNullStreams);
  /** Shared lifecycle: spawn, authenticate, then serve bounded process scans and one-shot VM reads. */
  function connect(names: string[], { lifetimeMs, onLost }: { lifetimeMs: number; onLost(): void }): Promise<ProcessSession & InputSession & { vm(): Promise<VmReading> }> {
      return new Promise((resolve, reject) => {
        const asked = new Set(names.map(n => n.toLowerCase()));
        const secret = (options.secret ?? (() => randomBytes(32).toString("hex")))();
        let child: ChildProcessWithoutNullStreams;
        try { child = launch(options.executable(), [], { windowsHide: true, stdio: ["pipe", "pipe", "ignore"] }); }
        catch { reject(new Error("Companion unavailable")); return; }
        let ready = false, closed = false, buffer = "", sequence = 0;
        type Pending = { n: number; kind: "scan" | "vm" | "input-ready" | "input-probe"; matches: ProcessMatch[]; indicators: VmIndicator[]; events: InputEvent[]; complete?: boolean; resolve(value: never): void; reject(e: Error): void; timer: ReturnType<typeof setTimeout> };
        let pending: Pending | undefined;
        const readyTimer = setTimeout(() => finish(new Error("Companion unavailable")), READY_MS);
        const send = (text: string) => { if (!closed && child.stdin.writable) child.stdin.write(`${text}\n`); };
        /** Ends the session once. A failure after READY is a loss the owner must act on; before READY it rejects the open. */
        function finish(error?: Error) {
          if (closed) return;
          closed = true;
          clearTimeout(readyTimer);
          if (pending) { clearTimeout(pending.timer); pending.reject(error ?? new Error("Companion closed")); pending = undefined; }
          try { if (child.stdin.writable) child.stdin.end(`RELEASE ${secret} 0\n`); } catch { /* Already gone. */ }
          // The companion also ends by itself with its lease; allow enough time for RELEASE cleanup (including explorer reload) before force-killing.
          const kill = setTimeout(() => { try { child.kill(); } catch { /* Already exited. */ } }, 5000);
          kill.unref?.();
          child.once("exit", () => clearTimeout(kill));
          if (error) { if (ready) onLost(); else reject(error); }
        }
        /** One bounded request for the shortcut hook. Replies are matched by sequence and allowlisted vocabulary. */
        function inputRequest(kind: "input-ready" | "input-probe", mode?: "check" | "enforce" | "restore", windowHandle?: bigint): Promise<boolean | InputProbe> {
          if (closed) return Promise.reject(new Error("Companion closed"));
          if (pending) return Promise.reject(new Error("Scan already running"));
          const n = ++sequence;
          const hwnd = mode === "enforce" && windowHandle && windowHandle > 0n ? ` ${windowHandle.toString()}` : "";
          return new Promise((res, rej) => {
            const timer = setTimeout(() => finish(new Error("Scan timed out")), INPUT_MS);
            pending = { n, kind, matches: [], indicators: [], events: [], resolve: res as never, reject: rej, timer };
            send(kind === "input-ready" ? `INPUT ${secret} ${n} ${mode}${hwnd}` : `INPUTPROBE ${secret} ${n}`);
          });
        }
        function handle(text: string) {
          if (!ready) {
            if (text !== `READY ${secret}`) throw new Error("Unauthenticated companion");
            ready = true; clearTimeout(readyTimer);
            for (const name of names) send(`FORBID ${secret} ${++sequence} ${name}`);
            resolve({
              scan() {
                if (closed) return Promise.reject(new Error("Companion closed"));
                if (pending) return Promise.reject(new Error("Scan already running"));
                const n = ++sequence;
                return new Promise<ProcessMatch[]>((res, rej) => {
                  const timer = setTimeout(() => finish(new Error("Scan timed out")), SCAN_MS);
                  pending = { n, kind: "scan", matches: [], indicators: [], events: [], resolve: res, reject: rej, timer };
                  send(`SCAN ${secret} ${n}`);
                });
              },
              vm() {
                if (closed) return Promise.reject(new Error("Companion closed"));
                if (pending) return Promise.reject(new Error("Scan already running"));
                const n = ++sequence;
                return new Promise<VmReading>((res, rej) => {
                  const timer = setTimeout(() => finish(new Error("Scan timed out")), SCAN_MS);
                  pending = { n, kind: "vm", matches: [], indicators: [], events: [], resolve: res, reject: rej, timer };
                  send(`VM ${secret} ${n}`);
                });
              },
              check: () => inputRequest("input-ready", "check") as Promise<boolean>,
              enforce: (windowHandle?: bigint) => inputRequest("input-ready", "enforce", windowHandle) as Promise<boolean>,
              restore: () => inputRequest("input-ready", "restore") as Promise<boolean>,
              probe: () => inputRequest("input-probe") as Promise<InputProbe>,
              close() { finish(); },
            });
            return;
          }
          const match = /^MATCH (\d{1,9}) ([A-Za-z0-9][A-Za-z0-9._-]{0,62}\.exe) (verified|unverified)$/i.exec(text);
          const done = /^DONE (\d{1,9})$/.exec(text);
          const signal = /^VMSIGNAL (\d{1,9}) ([a-z-]{1,24})$/.exec(text);
          const vmDone = /^VMDONE (\d{1,9}) (complete|incomplete)$/.exec(text);
          const inputReady = /^INPUTREADY (\d{1,9}) (ok|failed)$/.exec(text);
          const inputEvent = /^INPUTEVENT (\d{1,9}) (blocked|observed) ([a-z-]{1,16}) (\d{1,6})$/.exec(text);
          const inputDone = /^INPUTDONE (\d{1,9}) (healthy|unhealthy)$/.exec(text);
          if (!pending) throw new Error("Unexpected companion message");
          if (pending.kind === "input-ready") {
            if (!inputReady || Number(inputReady[1]) !== pending.n) throw new Error("Invalid companion message");
            const finished = pending; pending = undefined; clearTimeout(finished.timer);
            finished.resolve((inputReady[2] === "ok") as never);
            return;
          }
          if (pending.kind === "input-probe") {
            if (inputEvent && Number(inputEvent[1]) === pending.n && pending.events.length < MAX_EVENTS) {
              const kind = inputEvent[3]!, count = Number(inputEvent[4]);
              if (inputEvent[2] === "blocked" && (blockedInputKinds as readonly string[]).includes(kind)) pending.events.push({ disposition: "blocked", kind: kind as never, count });
              else if (inputEvent[2] === "observed" && (observedInputKinds as readonly string[]).includes(kind)) pending.events.push({ disposition: "observed", kind: kind as never, count });
              else throw new Error("Invalid companion message");
            } else if (inputDone && Number(inputDone[1]) === pending.n) {
              const finished = pending; pending = undefined; clearTimeout(finished.timer);
              finished.resolve({ healthy: inputDone[2] === "healthy", events: finished.events } as never);
            } else throw new Error("Invalid companion message");
            return;
          }
          if (pending.kind === "vm") {
            if (signal && Number(signal[1]) === pending.n && (vmIndicators as readonly string[]).includes(signal[2]!) && pending.indicators.length < vmIndicators.length) {
              if (!pending.indicators.includes(signal[2] as VmIndicator)) pending.indicators.push(signal[2] as VmIndicator);
            } else if (vmDone && Number(vmDone[1]) === pending.n) {
              const finished = pending; pending = undefined; clearTimeout(finished.timer);
              finished.resolve({ indicators: finished.indicators, complete: vmDone[2] === "complete" } as never);
            } else throw new Error("Invalid companion message");
            return;
          }
          if (match && Number(match[1]) === pending.n && asked.has(match[2]!.toLowerCase()) && pending.matches.length < asked.size) {
            pending.matches.push({ name: match[2]!, identity: match[3]!.toLowerCase() as ProcessMatch["identity"] });
          } else if (done && Number(done[1]) === pending.n) {
            const finished = pending; pending = undefined; clearTimeout(finished.timer); finished.resolve(finished.matches as never);
          } else throw new Error("Invalid companion message");
        }
        child.stdout.on("data", (data: Buffer) => {
          if (closed) return;
          buffer += data.toString("ascii");
          try {
            if (buffer.length > MAX_BUFFER) throw new Error("Oversized companion output");
            let newline: number;
            while ((newline = buffer.indexOf("\n")) !== -1) {
              const text = buffer.slice(0, newline).replace(/\r$/, ""); buffer = buffer.slice(newline + 1);
              if (text.length > MAX_LINE) throw new Error("Oversized companion line");
              handle(text);
            }
            if (buffer.length > MAX_LINE) throw new Error("Oversized companion line");
          } catch (error) { finish(error as Error); }
        });
        child.stdin.on("error", () => finish(new Error("Companion channel lost")));
        child.on("error", () => finish(new Error("Companion unavailable")));
        child.on("exit", () => finish(new Error("Companion exited")));
        send(`ARM ${secret} ${options.mainPid ?? process.pid} ${Math.max(1000, Math.min(PRODUCTION_LEASE_MAX_MS, Math.floor(lifetimeMs)))}`);
      });
  }
  return {
    /** A companion dedicated to the shortcut hook. The hook exists only while this channel does. */
    async openInput(opened) {
      const session = await connect([], opened);
      return { check: session.check, enforce: session.enforce, restore: session.restore, probe: session.probe, close: session.close };
    },
    open(names, opened) {
      if (names.length === 0 || names.length > 64 || !names.every(n => NAME.test(n))) return Promise.reject(new Error("Invalid inspection request"));
      return connect(names, opened);
    },
    /** One bounded, short-lived read of documented VM markers; the companion is released immediately after. */
    async read() {
      const session = await connect([], { lifetimeMs: 10_000, onLost() {} });
      try { return await session.vm(); } finally { session.close(); }
    },
  };
}
