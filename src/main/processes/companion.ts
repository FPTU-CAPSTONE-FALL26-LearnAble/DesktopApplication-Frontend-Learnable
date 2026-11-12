import { spawn as nodeSpawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { randomBytes } from "node:crypto";
import type { ProcessMatch, ProcessSource } from "./observer";

type Spawn = (file: string, args: string[], options: { windowsHide: true; stdio: ["pipe", "pipe", "ignore"] }) => ChildProcessWithoutNullStreams;
const NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,62}\.exe$/i;
const MAX_LINE = 256, MAX_BUFFER = 4096, READY_MS = 3000, SCAN_MS = 4000;

/**
 * Launches the fixed standard-user companion over private inherited pipes. The executable path is chosen by the
 * caller from the installed app location, never from policy, renderer input or the environment. Only exact,
 * allowlisted message shapes are accepted from it, and only for names main asked about.
 */
export function createCompanionSource(options: { executable(): string; spawn?: Spawn; mainPid?: number; secret?: () => string }): ProcessSource {
  const launch: Spawn = options.spawn ?? ((file, args, o) => nodeSpawn(file, args, o) as unknown as ChildProcessWithoutNullStreams);
  return {
    open(names, { lifetimeMs, onLost }) {
      return new Promise((resolve, reject) => {
        if (names.length === 0 || names.length > 64 || !names.every(n => NAME.test(n))) { reject(new Error("Invalid inspection request")); return; }
        const asked = new Set(names.map(n => n.toLowerCase()));
        const secret = (options.secret ?? (() => randomBytes(32).toString("hex")))();
        let child: ChildProcessWithoutNullStreams;
        try { child = launch(options.executable(), [], { windowsHide: true, stdio: ["pipe", "pipe", "ignore"] }); }
        catch { reject(new Error("Companion unavailable")); return; }
        let ready = false, closed = false, buffer = "", sequence = 0;
        let pending: { n: number; matches: ProcessMatch[]; resolve(m: ProcessMatch[]): void; reject(e: Error): void; timer: ReturnType<typeof setTimeout> } | undefined;
        const readyTimer = setTimeout(() => finish(new Error("Companion unavailable")), READY_MS);
        const send = (text: string) => { if (!closed && child.stdin.writable) child.stdin.write(`${text}\n`); };
        /** Ends the session once. A failure after READY is a loss the owner must act on; before READY it rejects the open. */
        function finish(error?: Error) {
          if (closed) return;
          closed = true;
          clearTimeout(readyTimer);
          if (pending) { clearTimeout(pending.timer); pending.reject(error ?? new Error("Companion closed")); pending = undefined; }
          try { if (child.stdin.writable) child.stdin.end(`RELEASE ${secret} 0\n`); } catch { /* Already gone. */ }
          // The companion also ends by itself with its lease; this handle is the one process main owns.
          const kill = setTimeout(() => { try { child.kill(); } catch { /* Already exited. */ } }, 1000);
          kill.unref?.();
          child.once("exit", () => clearTimeout(kill));
          if (error) { if (ready) onLost(); else reject(error); }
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
                  pending = { n, matches: [], resolve: res, reject: rej, timer };
                  send(`SCAN ${secret} ${n}`);
                });
              },
              close() { finish(); },
            });
            return;
          }
          const match = /^MATCH (\d{1,9}) ([A-Za-z0-9][A-Za-z0-9._-]{0,62}\.exe) (verified|unverified)$/i.exec(text);
          const done = /^DONE (\d{1,9})$/.exec(text);
          if (!pending) throw new Error("Unexpected companion message");
          if (match && Number(match[1]) === pending.n && asked.has(match[2]!.toLowerCase()) && pending.matches.length < asked.size) {
            pending.matches.push({ name: match[2]!, identity: match[3]!.toLowerCase() as ProcessMatch["identity"] });
          } else if (done && Number(done[1]) === pending.n) {
            const finished = pending; pending = undefined; clearTimeout(finished.timer); finished.resolve(finished.matches);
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
        send(`ARM ${secret} ${options.mainPid ?? process.pid} ${Math.max(1000, Math.min(300000, Math.floor(lifetimeMs)))}`);
      });
    },
  };
}
